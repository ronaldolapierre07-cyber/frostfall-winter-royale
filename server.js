const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 4173);
const users = new Map();
const rooms = new Map();

function send(response, status, value) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  response.end(JSON.stringify(value));
}

function cleanStaleUsers() {
  const cutoff = Date.now() - 30000;
  for (const [id, user] of users) {
    if (user.seenAt >= cutoff) continue;
    users.delete(id);
    if (user.roomId) removeFromRoom(user, 'disconnect');
  }
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    roomId: user.roomId,
    position: user.position
  };
}

function roomFor(user) {
  return user.roomId ? rooms.get(user.roomId) || null : null;
}

function roomSnapshot(room) {
  return {
    id: room.id,
    ownerId: room.ownerId,
    started: room.started,
    members: room.members
      .map(id => users.get(id))
      .filter(Boolean)
      .map(publicUser)
  };
}

function removeFromRoom(user, reason) {
  const room = roomFor(user);
  if (!room) {
    user.roomId = null;
    return;
  }
  room.members = room.members.filter(id => id !== user.id);
  user.roomId = null;
  for (const memberId of room.members) {
    users.get(memberId)?.events.push({ type: 'party_update', reason, party: roomSnapshot(room) });
  }
  if (room.members.length === 0 || room.ownerId === user.id) {
    for (const memberId of room.members) {
      const member = users.get(memberId);
      if (member) {
        member.roomId = null;
        member.events.push({ type: 'party_closed' });
      }
    }
    rooms.delete(room.id);
  }
}

async function readJson(request) {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 8192) throw new Error('Request too large');
  }
  return body ? JSON.parse(body) : {};
}

function requireUser(id) {
  const user = users.get(id);
  if (!user || Date.now() - user.seenAt > 30000) throw new Error('Reconnect to the online lobby.');
  user.seenAt = Date.now();
  return user;
}

async function handleApi(request, response, url) {
  cleanStaleUsers();
  try {
    if (request.method === 'POST' && url.pathname === '/api/connect') {
      const { id, name } = await readJson(request);
      const normalizedName = String(name || '').trim().replace(/\s+/g, ' ');
      if (!/^[\p{L}\p{N}_ -]{3,20}$/u.test(normalizedName)) {
        return send(response, 400, { error: 'Le pseudo doit contenir 3 à 20 lettres, chiffres, espaces, tirets ou underscores.' });
      }
      if (!/^[a-zA-Z0-9-]{8,80}$/.test(String(id || ''))) {
        return send(response, 400, { error: 'Identifiant de joueur invalide.' });
      }
      const existing = users.get(id);
      const duplicate = [...users.values()].some(user =>
        user.id !== id && user.name.toLocaleLowerCase() === normalizedName.toLocaleLowerCase()
      );
      if (duplicate) return send(response, 409, { error: 'Ce pseudo est déjà utilisé par un joueur connecté.' });
      const user = existing || { id, events: [], roomId: null, position: null };
      user.name = normalizedName;
      user.seenAt = Date.now();
      users.set(id, user);
      return send(response, 200, { player: publicUser(user) });
    }

    if (url.pathname === '/api/poll' && request.method === 'GET') {
      const user = requireUser(url.searchParams.get('id'));
      const room = roomFor(user);
      const events = user.events.splice(0, 30);
      return send(response, 200, {
        player: publicUser(user),
        party: room ? roomSnapshot(room) : null,
        events,
        players: [...users.values()]
          .filter(candidate => candidate.id !== user.id)
          .map(publicUser)
      });
    }

    if (request.method !== 'POST') return send(response, 405, { error: 'Method not allowed.' });
    const body = await readJson(request);
    const user = requireUser(body.id);

    if (url.pathname === '/api/search') {
      const query = String(body.query || '').trim().toLocaleLowerCase();
      if (query.length < 2) return send(response, 200, { players: [] });
      const players = [...users.values()]
        .filter(candidate => candidate.id !== user.id && candidate.name.toLocaleLowerCase().includes(query))
        .slice(0, 8)
        .map(candidate => ({
          id: candidate.id,
          name: candidate.name,
          available: !candidate.roomId
        }));
      return send(response, 200, { players });
    }

    if (url.pathname === '/api/party/create') {
      if (user.roomId) return send(response, 409, { error: 'Tu es déjà dans un groupe.' });
      const room = { id: randomUUID().slice(0, 8).toUpperCase(), ownerId: user.id, members: [user.id], started: false };
      rooms.set(room.id, room);
      user.roomId = room.id;
      return send(response, 200, { party: roomSnapshot(room) });
    }

    if (url.pathname === '/api/party/invite') {
      const room = roomFor(user);
      const target = users.get(String(body.targetId || ''));
      if (!room) return send(response, 409, { error: 'Crée un groupe avant d’inviter quelqu’un.' });
      if (!target || Date.now() - target.seenAt > 30000) return send(response, 404, { error: 'Ce joueur n’est plus connecté.' });
      if (room.members.length >= 2) return send(response, 409, { error: 'Le groupe est complet.' });
      if (target.roomId) return send(response, 409, { error: 'Ce joueur est déjà dans un groupe.' });
      target.events.push({
        type: 'invite',
        roomId: room.id,
        inviterId: user.id,
        inviterName: user.name
      });
      return send(response, 200, { sent: true, name: target.name });
    }

    if (url.pathname === '/api/party/respond') {
      const room = rooms.get(String(body.roomId || ''));
      if (!room) return send(response, 404, { error: 'Ce groupe n’existe plus.' });
      if (body.accept !== true) {
        users.get(String(body.inviterId || ''))?.events.push({ type: 'invite_declined', name: user.name });
        return send(response, 200, { accepted: false });
      }
      if (room.started || room.members.length >= 2 || user.roomId) {
        return send(response, 409, { error: 'Ce groupe n’est plus disponible.' });
      }
      room.members.push(user.id);
      user.roomId = room.id;
      for (const memberId of room.members) {
        users.get(memberId)?.events.push({ type: 'party_update', party: roomSnapshot(room) });
      }
      return send(response, 200, { accepted: true, party: roomSnapshot(room) });
    }

    if (url.pathname === '/api/party/start') {
      const room = roomFor(user);
      if (!room || room.ownerId !== user.id) return send(response, 403, { error: 'Seul le chef du groupe peut lancer la partie.' });
      if (room.members.length !== 2) return send(response, 409, { error: 'Invite un joueur avant de lancer la partie.' });
      room.started = true;
      for (const memberId of room.members) {
        users.get(memberId)?.events.push({ type: 'match_start', party: roomSnapshot(room) });
      }
      return send(response, 200, { started: true, party: roomSnapshot(room) });
    }

    if (url.pathname === '/api/party/leave') {
      removeFromRoom(user, 'leave');
      return send(response, 200, { left: true });
    }

    if (url.pathname === '/api/position') {
      const room = roomFor(user);
      if (!room || !room.started) return send(response, 409, { error: 'Tu n’es pas dans une partie en équipe.' });
      const { x, z, health, angle } = body.position || {};
      if (![x, z, health, angle].every(Number.isFinite)) return send(response, 400, { error: 'Position invalide.' });
      user.position = {
        x: Math.max(-1800, Math.min(1800, x)),
        z: Math.max(-1800, Math.min(1800, z)),
        health: Math.max(0, Math.min(100, health)),
        angle
      };
      return send(response, 200, { received: true });
    }

    return send(response, 404, { error: 'Route not found.' });
  } catch (error) {
    return send(response, error instanceof SyntaxError ? 400 : 400, { error: error.message || 'Invalid request.' });
  }
}

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml'
};

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
  if (request.method === 'GET' && url.pathname === '/healthz') {
    response.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    return response.end('ok');
  }
  if (url.pathname.startsWith('/api/')) return handleApi(request, response, url);

  const requested = url.pathname === '/' ? '/Frostfall.html' : decodeURIComponent(url.pathname);
  const file = path.resolve(ROOT, `.${requested}`);
  if (!file.startsWith(`${ROOT}${path.sep}`)) {
    response.writeHead(403);
    return response.end('Forbidden');
  }
  try {
    const contents = await fs.promises.readFile(file);
    response.writeHead(200, {
      'Content-Type': contentTypes[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    response.end(contents);
  } catch {
    response.writeHead(404);
    response.end('Not found');
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Frostfall lobby server ready on http://localhost:${PORT}`);
});
