const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const menu = document.getElementById('menu');
const hud = document.getElementById('hud');
const endScreen = document.getElementById('end');

const skins = [
  { name: 'Aurore', color: '#43b9e8', light: '#b7f4ff' },
  { name: 'Pine Scout', color: '#54a84e', light: '#ccf5ab' },
  { name: 'Éclipse', color: '#7658c8', light: '#dcc8ff' }
];
const rarities = [
  { name: 'COMMUNE', color: '#d8e2eb', multiplier: 1 },
  { name: 'RARE', color: '#53b8ff', multiplier: 1.35 },
  { name: 'ÉPIQUE', color: '#c27bff', multiplier: 1.75 },
  { name: 'LÉGENDAIRE', color: '#ffb536', multiplier: 2.3 }
];
const weaponTypes = [
  { name: 'Aurore AR', damage: 34, magazine: 24, cooldown: .25, ammo: 72 },
  { name: 'Cryo SMG', damage: 19, magazine: 36, cooldown: .11, ammo: 108 },
  { name: 'Perceneige', damage: 68, magazine: 6, cooldown: .8, ammo: 24 },
  { name: 'Avalanche', damage: 52, magazine: 8, cooldown: .65, ammo: 32 }
];
let selectedSkin = 0;
let running = false;
let keys = {};
let last = 0;
let elapsed = 0;
let zoneTime = 30;
let player;
let enemies = [];
let bullets = [];
let particles = [];
let ammo = 24;
let reserve = 72;
let equippedWeapon = { ...weaponTypes[0], rarity: rarities[0] };
let shotCooldown = 0;
let aimX = innerWidth / 2;
let aimY = innerHeight / 2;
let mobileMove = { x: 0, y: 0 };
let mobileFiring = false;
let gamepadAimActive = false;
let previousGamepadButtons = [];
let onlineClient = null;
let onlineParty = null;
let onlineTeammate = null;
let onlineMatch = false;
let onlinePollTimer = null;
let lastPositionSent = 0;
let positionRequestPending = false;
const pendingInvites = new Map();
let searchTimer = null;
const worldProps = [];
const WORLD = 1800;

const skinRoot = document.getElementById('skins');
skins.forEach((skin, index) => {
  const button = document.createElement('button');
  button.className = 'skin' + (index === 0 ? ' selected' : '');
  button.style.setProperty('--skin', skin.color);
  button.innerHTML = `<span>${skin.name}</span>`;
  button.onclick = () => {
    selectedSkin = index;
    document.querySelectorAll('.skin').forEach((item, i) => item.classList.toggle('selected', i === index));
  };
  skinRoot.appendChild(button);
});

function resize() {
  canvas.width = innerWidth * devicePixelRatio;
  canvas.height = innerHeight * devicePixelRatio;
  canvas.style.width = innerWidth + 'px';
  canvas.style.height = innerHeight + 'px';
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
}
addEventListener('resize', resize);
resize();

function makeWorld() {
  worldProps.length = 0;
  for (let i = 0; i < 54; i++) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 240 + Math.random() * (WORLD - 300);
    worldProps.push({ kind: 'pine', x: Math.cos(angle) * radius, z: Math.sin(angle) * radius, size: .75 + Math.random() * .7 });
  }
  for (let i = 0; i < 12; i++) {
    worldProps.push({
      kind: 'cabin',
      x: (Math.random() - .5) * 1400,
      z: (Math.random() - .5) * 1400,
      size: .85 + Math.random() * .4,
      color: ['#bf7650', '#d2a15f', '#7b91a8'][i % 3],
      angle: Math.random() * Math.PI
    });
  }
  worldProps.push({ kind: 'bus', x: -180, z: 310, size: 1, angle: -.22 });
  worldProps.push({ kind: 'townhall', x: 180, z: -310, size: 1.4, angle: .15 });
  const chestSpots = [
    [-180, -250], [260, -130], [-360, 140],
    [390, 320], [-40, 510], [580, -430]
  ];
  chestSpots.forEach(([x, z]) => worldProps.push({
    kind: 'chest', x, z, opened: false, size: 1
  }));
}

function startGame(isOnline = false) {
  running = true;
  onlineMatch = isOnline;
  document.getElementById('mobileControls').classList.remove('hidden');
  onlineTeammate = null;
  menu.classList.add('hidden');
  endScreen.classList.add('hidden');
  hud.classList.remove('hidden');
  elapsed = 0;
  zoneTime = 30;
  ammo = 24;
  reserve = 72;
  equippedWeapon = { ...weaponTypes[0], rarity: rarities[0] };
  shotCooldown = 0;
  bullets = [];
  particles = [];
  player = { x: 0, z: 0, health: 100, angle: 0, speed: 250 };
  enemies = [];
  makeWorld();
  for (let i = 0; i < 7; i++) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 330 + Math.random() * 600;
    enemies.push({
      x: Math.cos(angle) * radius, z: Math.sin(angle) * radius,
      health: 100, speed: 45 + Math.random() * 25,
      color: skins[(i + 1) % skins.length].color,
      angle: 0, shoot: 2 + Math.random() * 2
    });
  }
  updateHud();
}

document.getElementById('play').onclick = () => startGame(false);
document.getElementById('restart').onclick = () => startGame(false);
addEventListener('keydown', event => {
  keys[event.key.toLowerCase()] = true;
  if (event.key.toLowerCase() === 'r' && !event.repeat) reload();
  if (event.key.toLowerCase() === 'e' && !event.repeat) openNearbyChest();
});
addEventListener('keyup', event => { keys[event.key.toLowerCase()] = false; });
canvas.addEventListener('mousemove', event => {
  aimX = event.clientX;
  aimY = event.clientY;
  if (player) player.angle = Math.atan2(event.clientX - innerWidth / 2, innerHeight * .72 - event.clientY);
});
canvas.addEventListener('mousedown', shoot);

const moveStick = document.getElementById('moveStick');
const moveKnob = document.getElementById('moveKnob');
let movePointerId = null;

function updateMoveStick(event) {
  const rect = moveStick.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  let dx = event.clientX - centerX;
  let dy = event.clientY - centerY;
  const radius = rect.width * .34;
  const distance = Math.hypot(dx, dy);
  if (distance > radius) {
    dx = dx / distance * radius;
    dy = dy / distance * radius;
  }
  moveKnob.style.transform = `translate(${dx}px, ${dy}px)`;
  mobileMove.x = dx / radius;
  mobileMove.y = -dy / radius;
}

moveStick.addEventListener('pointerdown', event => {
  movePointerId = event.pointerId;
  moveStick.setPointerCapture(event.pointerId);
  updateMoveStick(event);
});
moveStick.addEventListener('pointermove', event => {
  if (event.pointerId === movePointerId) updateMoveStick(event);
});
function resetMoveStick(event) {
  if (event.pointerId !== movePointerId) return;
  movePointerId = null;
  mobileMove.x = 0;
  mobileMove.y = 0;
  moveKnob.style.transform = 'translate(0, 0)';
}
moveStick.addEventListener('pointerup', resetMoveStick);
moveStick.addEventListener('pointercancel', resetMoveStick);

const fireButton = document.getElementById('fireButton');
fireButton.addEventListener('pointerdown', event => {
  event.preventDefault();
  fireButton.setPointerCapture(event.pointerId);
  mobileFiring = true;
  shoot();
});
fireButton.addEventListener('pointerup', () => { mobileFiring = false; });
fireButton.addEventListener('pointercancel', () => { mobileFiring = false; });

document.getElementById('reloadButton').addEventListener('pointerdown', event => {
  event.preventDefault();
  reload();
});
document.getElementById('chestButton').addEventListener('pointerdown', event => {
  event.preventDefault();
  openNearbyChest();
});

function updateTouchAim(event) {
  const touch = event.touches[0];
  if (!touch) return;
  aimX = touch.clientX;
  aimY = touch.clientY;
}
canvas.addEventListener('touchstart', event => {
  if (!running) return;
  event.preventDefault();
  updateTouchAim(event);
  mobileFiring = true;
  shoot();
}, { passive: false });
canvas.addEventListener('touchmove', event => {
  if (!running) return;
  event.preventDefault();
  updateTouchAim(event);
}, { passive: false });
canvas.addEventListener('touchend', () => { mobileFiring = false; });
canvas.addEventListener('touchcancel', () => { mobileFiring = false; });

function getClientId() {
  return crypto.randomUUID();
}

async function lobbyRequest(path, body) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Impossible de contacter le salon.');
  return result;
}

function setLobbyMessage(message) {
  document.getElementById('onlineStatus').textContent = message;
  document.getElementById('profileStatus').textContent = onlineClient ? '' : message;
}

function renderParty() {
  const root = document.getElementById('partyMembers');
  root.replaceChildren();
  const createButton = document.getElementById('createParty');
  const startButton = document.getElementById('startOnline');
  const hasParty = Boolean(onlineParty);
  createButton.classList.toggle('hidden', hasParty);
  startButton.classList.toggle('hidden', !hasParty);

  if (!onlineParty) {
    startButton.disabled = true;
    return;
  }
  for (const member of onlineParty.members) {
    const row = document.createElement('div');
    row.className = 'lobby-player';
    const name = document.createElement('span');
    name.textContent = member.name;
    const status = document.createElement('span');
    status.className = 'player-state';
    status.textContent = member.id === onlineParty.ownerId ? 'CHEF' : 'ÉQUIPE';
    row.append(name, status);
    root.appendChild(row);
  }
  const isLeader = onlineParty.ownerId === onlineClient?.id;
  startButton.disabled = !isLeader || onlineParty.members.length < 2 || onlineParty.started;
  startButton.textContent = onlineParty.started ? 'PARTIE EN COURS' : 'LANCER EN ÉQUIPE';
  document.getElementById('createParty').disabled = hasParty;
}

function renderSearchResults(players) {
  const root = document.getElementById('playerResults');
  root.replaceChildren();
  for (const player of players) {
    const row = document.createElement('div');
    row.className = 'lobby-player';
    const name = document.createElement('span');
    name.textContent = player.name;
    const button = document.createElement('button');
    button.textContent = player.available ? 'INVITER' : 'INDISPONIBLE';
    button.disabled = !player.available || !onlineParty || onlineParty.members.length >= 2;
    button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        await lobbyRequest('/api/party/invite', { id: onlineClient.id, targetId: player.id });
        button.textContent = 'INVITATION ENVOYÉE';
        setLobbyMessage(`Invitation envoyée à ${player.name}.`);
      } catch (error) {
        button.disabled = false;
        setLobbyMessage(error.message);
      }
    });
    row.append(name, button);
    root.appendChild(row);
  }
}

function renderInvites() {
  const root = document.getElementById('incomingInvites');
  root.replaceChildren();
  for (const [roomId, invite] of pendingInvites) {
    const row = document.createElement('div');
    row.className = 'lobby-player';
    const label = document.createElement('span');
    label.textContent = `${invite.inviterName} t’invite`;
    const accept = document.createElement('button');
    accept.textContent = 'ACCEPTER';
    accept.addEventListener('click', async () => {
      accept.disabled = true;
      try {
        const result = await lobbyRequest('/api/party/respond', {
          id: onlineClient.id,
          roomId,
          inviterId: invite.inviterId,
          accept: true
        });
        onlineParty = result.party;
        pendingInvites.delete(roomId);
        renderParty();
        renderInvites();
        setLobbyMessage('Tu as rejoint le groupe.');
      } catch (error) {
        setLobbyMessage(error.message);
        pendingInvites.delete(roomId);
        renderInvites();
      }
    });
    row.append(label, accept);
    root.appendChild(row);
  }
}

function handleLobbyEvents(events) {
  for (const event of events) {
    if (event.type === 'invite') {
      pendingInvites.set(event.roomId, event);
      renderInvites();
      setLobbyMessage(`${event.inviterName} t’invite dans son groupe.`);
    } else if (event.type === 'invite_declined') {
      setLobbyMessage(`${event.name} a refusé l’invitation.`);
    } else if (event.type === 'party_update') {
      onlineParty = event.party;
      renderParty();
      setLobbyMessage('Le groupe a été mis à jour.');
    } else if (event.type === 'party_closed') {
      onlineParty = null;
      renderParty();
      setLobbyMessage('Le chef a quitté le groupe.');
    } else if (event.type === 'match_start') {
      onlineParty = event.party;
      renderParty();
      if (!running) startGame(true);
    }
  }
}

async function pollLobby() {
  if (!onlineClient) return;
  try {
    const response = await fetch(`/api/poll?id=${encodeURIComponent(onlineClient.id)}`, { cache: 'no-store' });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Connexion au salon perdue.');
    onlineParty = result.party;
    handleLobbyEvents(result.events);
    if (onlineParty?.started && !running) startGame(true);
    if (onlineMatch && onlineParty?.started) {
      onlineTeammate = onlineParty.members.find(member => member.id !== onlineClient.id) || null;
    } else {
      onlineTeammate = null;
    }
    renderParty();
    const search = document.getElementById('searchPlayer').value.trim();
    if (search.length >= 2 && !onlineParty?.started) await searchPlayers(search);
  } catch (error) {
    setLobbyMessage(error.message);
  } finally {
    if (onlineClient) {
      onlinePollTimer = setTimeout(pollLobby, onlineMatch ? 250 : 1200);
    }
  }
}

async function searchPlayers(query) {
  if (!onlineClient || query.length < 2) {
    renderSearchResults([]);
    return;
  }
  try {
    const result = await lobbyRequest('/api/search', { id: onlineClient.id, query });
    renderSearchResults(result.players);
  } catch (error) {
    setLobbyMessage(error.message);
  }
}

document.getElementById('connectOnline').addEventListener('click', async () => {
  const input = document.getElementById('playerName');
  const name = input.value.trim();
  if (name.length < 3) {
    setLobbyMessage('Choisis un pseudo de 3 à 20 caractères.');
    return;
  }
  if (location.protocol === 'file:') {
    setLobbyMessage('Le salon en ligne doit être ouvert depuis son site web.');
    return;
  }
  const button = document.getElementById('connectOnline');
  button.disabled = true;
  try {
    onlineClient = { id: getClientId(), name };
    await lobbyRequest('/api/connect', onlineClient);
    document.getElementById('profileStatus').textContent = '';
    document.getElementById('profileSetup').classList.add('hidden');
    document.getElementById('lobbySetup').classList.remove('hidden');
    setLobbyMessage(`Connecté comme ${name}. Crée un groupe ou cherche un joueur.`);
    if (onlinePollTimer) clearTimeout(onlinePollTimer);
    pollLobby();
  } catch (error) {
    onlineClient = null;
    button.disabled = false;
    setLobbyMessage(error.message);
  }
});

document.getElementById('playerName').addEventListener('keydown', event => {
  if (event.key === 'Enter') document.getElementById('connectOnline').click();
});
document.getElementById('searchPlayer').addEventListener('input', event => {
  clearTimeout(searchTimer);
  const query = event.target.value.trim();
  searchTimer = setTimeout(() => searchPlayers(query), 250);
});
document.getElementById('createParty').addEventListener('click', async () => {
  if (!onlineClient) return;
  try {
    const result = await lobbyRequest('/api/party/create', { id: onlineClient.id });
    onlineParty = result.party;
    renderParty();
    setLobbyMessage('Groupe créé. Cherche le pseudo de ton ami pour l’inviter.');
  } catch (error) {
    setLobbyMessage(error.message);
  }
});
document.getElementById('startOnline').addEventListener('click', async () => {
  if (!onlineClient) return;
  try {
    const result = await lobbyRequest('/api/party/start', { id: onlineClient.id });
    onlineParty = result.party;
    renderParty();
    startGame(true);
  } catch (error) {
    setLobbyMessage(error.message);
  }
});

function reload() {
  if (!running || ammo === equippedWeapon.magazine || reserve === 0) return;
  const amount = Math.min(equippedWeapon.magazine - ammo, reserve);
  ammo += amount;
  reserve -= amount;
  updateHud();
}

function shoot() {
  if (!running) return;
  if (shotCooldown > 0) return;
  if (ammo <= 0) return reload();
  shotCooldown = equippedWeapon.cooldown;
  ammo--;
  const spreadSize = equippedWeapon.name === 'Avalanche' ? .16 : equippedWeapon.name === 'Perceneige' ? .006 : .035;
  const spread = (Math.random() - .5) * spreadSize;
  bullets.push({
    x: player.x, z: player.z,
    vx: Math.sin(player.angle + spread) * (equippedWeapon.name === 'Perceneige' ? 1400 : 850),
    vz: Math.cos(player.angle + spread) * (equippedWeapon.name === 'Perceneige' ? 1400 : 850),
    damage: equippedWeapon.damage * equippedWeapon.rarity.multiplier,
    enemy: false, life: 1.5
  });
  for (let i = 0; i < 4; i++) particles.push({
    x: player.x, z: player.z, vx: (Math.random() - .5) * 80,
    vz: (Math.random() - .5) * 80, life: .24, color: '#fff2a1'
  });
  updateHud();
}

function openNearbyChest() {
  if (!running) return;
  const chest = worldProps
    .filter(prop => prop.kind === 'chest' && !prop.opened)
    .map(prop => ({ prop, distance: Math.hypot(prop.x - player.x, prop.z - player.z) }))
    .filter(item => item.distance < 190)
    .sort((a, b) => a.distance - b.distance)[0]?.prop;
  if (!chest) return;

  chest.opened = true;
  const roll = Math.random();
  const rarity = rarities[roll < .48 ? 0 : roll < .8 ? 1 : roll < .96 ? 2 : 3];
  const weapon = weaponTypes[Math.floor(Math.random() * weaponTypes.length)];
  equippedWeapon = { ...weapon, rarity };
  ammo = weapon.magazine;
  reserve = weapon.ammo;
  for (let i = 0; i < 22; i++) {
    particles.push({
      x: chest.x, z: chest.z,
      vx: (Math.random() - .5) * 180, vz: (Math.random() - .5) * 180,
      life: .9, color: rarity.color
    });
  }
  updateHud();
}

function updateHud() {
  document.getElementById('alive').textContent = enemies.length + 1;
  document.getElementById('ammo').textContent = ammo;
  document.querySelector('.ammo small').textContent = `/ ${reserve}`;
  const weaponLabel = document.getElementById('weaponName');
  weaponLabel.textContent = `${equippedWeapon.name} • ${equippedWeapon.rarity.name}`;
  weaponLabel.style.color = equippedWeapon.rarity.color;
  document.getElementById('healthFill').style.width = (player ? Math.max(0, player.health) : 100) + '%';
  document.getElementById('healthText').textContent = player ? Math.max(0, Math.ceil(player.health)) : 100;
  const nearbyChest = player && worldProps.some(prop =>
    prop.kind === 'chest' && !prop.opened && Math.hypot(prop.x - player.x, prop.z - player.z) < 190
  );
  document.getElementById('chestHint').classList.toggle('hidden', !running || !nearbyChest);
}

function update(dt) {
  if (!running) return;
  elapsed += dt;
  shotCooldown = Math.max(0, shotCooldown - dt);
  if (mobileFiring) shoot();
  zoneTime -= dt;
  if (zoneTime <= 0) {
    zoneTime = 30;
    enemies.forEach(enemy => enemy.health -= 8);
  }
  document.getElementById('timer').textContent = Math.ceil(zoneTime) + 's';

  const gamepad = [...(navigator.getGamepads?.() || [])].find(pad => pad?.connected);
  const deadzone = 0.18;
  let stickForward = 0;
  let stickSide = 0;
  gamepadAimActive = false;
  if (gamepad) {
    const leftX = gamepad.axes[0] || 0;
    const leftY = gamepad.axes[1] || 0;
    stickSide = Math.abs(leftX) > deadzone ? leftX : 0;
    stickForward = Math.abs(leftY) > deadzone ? -leftY : 0;

    const rightX = gamepad.axes[2] || 0;
    const rightY = gamepad.axes[3] || 0;
    if (Math.hypot(rightX, rightY) > deadzone) {
      player.angle = Math.atan2(rightX, -rightY);
      gamepadAimActive = true;
    }

    if (gamepad.buttons[7]?.pressed) shoot();
    if (gamepad.buttons[2]?.pressed && !previousGamepadButtons[2]) reload();
    if (gamepad.buttons[3]?.pressed && !previousGamepadButtons[3]) openNearbyChest();
    previousGamepadButtons = gamepad.buttons.map(button => button.pressed);
  } else {
    previousGamepadButtons = [];
  }
  if (!gamepadAimActive) {
    player.angle = Math.atan2(aimX - innerWidth / 2, innerHeight * .72 - aimY);
  }
  let forward = Math.max(-1, Math.min(1,
    (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0) + stickForward + mobileMove.y
  ));
  let side = Math.max(-1, Math.min(1,
    (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0) + stickSide + mobileMove.x
  ));
  const moveLength = Math.hypot(forward, side) || 1;
  const fx = Math.sin(player.angle), fz = Math.cos(player.angle);
  const rx = Math.cos(player.angle), rz = -Math.sin(player.angle);
  player.x += (fx * forward + rx * side) / moveLength * player.speed * dt;
  player.z += (fz * forward + rz * side) / moveLength * player.speed * dt;
  player.x = Math.max(-WORLD + 30, Math.min(WORLD - 30, player.x));
  player.z = Math.max(-WORLD + 30, Math.min(WORLD - 30, player.z));
  if (onlineMatch && onlineClient && Date.now() - lastPositionSent >= 250 && !positionRequestPending) {
    sendOnlinePosition();
  }

  for (const enemy of enemies) {
    const dx = player.x - enemy.x, dz = player.z - enemy.z;
    const distance = Math.hypot(dx, dz) || 1;
    enemy.angle = Math.atan2(dx, dz);
    if (distance > 270) {
      enemy.x += dx / distance * enemy.speed * dt;
      enemy.z += dz / distance * enemy.speed * dt;
    }
    enemy.shoot -= dt;
    if (enemy.shoot <= 0 && distance < 680) {
      enemy.shoot = 2 + Math.random() * 2;
      bullets.push({ x: enemy.x, z: enemy.z, vx: dx / distance * 320, vz: dz / distance * 320, enemy: true, life: 2 });
    }
  }

  for (const bullet of bullets) {
    bullet.x += bullet.vx * dt;
    bullet.z += bullet.vz * dt;
    bullet.life -= dt;
    if (bullet.enemy) {
      if (Math.hypot(bullet.x - player.x, bullet.z - player.z) < 34) {
        bullet.life = 0;
        player.health -= 5;
      }
    } else {
      for (const enemy of enemies) {
        if (enemy.health > 0 && Math.hypot(bullet.x - enemy.x, bullet.z - enemy.z) < 38) {
          bullet.life = 0;
          enemy.health -= bullet.damage;
        }
      }
    }
  }
  bullets = bullets.filter(b => b.life > 0);
  for (const enemy of enemies.filter(e => e.health <= 0)) {
    for (let i = 0; i < 14; i++) particles.push({
      x: enemy.x, z: enemy.z, vx: (Math.random() - .5) * 160,
      vz: (Math.random() - .5) * 160, life: .8, color: enemy.color
    });
  }
  enemies = enemies.filter(enemy => enemy.health > 0);
  particles.forEach(p => { p.x += p.vx * dt; p.z += p.vz * dt; p.life -= dt; });
  particles = particles.filter(p => p.life > 0);

  if (player.health <= 0) finish(false);
  if (enemies.length === 0) finish(true);
  updateHud();
}

function finish(win) {
  running = false;
  mobileFiring = false;
  document.getElementById('mobileControls').classList.add('hidden');
  if (onlineMatch && onlineClient) {
    lobbyRequest('/api/party/leave', { id: onlineClient.id })
      .then(() => { onlineParty = null; onlineMatch = false; renderParty(); })
      .catch(error => setLobbyMessage(error.message));
  }
  hud.classList.add('hidden');
  endScreen.classList.remove('hidden');
  document.getElementById('endTitle').textContent = win ? 'VICTOIRE !' : 'ÉLIMINÉ';
  document.getElementById('endText').textContent = win
    ? `Fête glacée remportée en ${Math.floor(elapsed)} secondes.`
    : `Tu as éliminé ${7 - enemies.length} joueur${7 - enemies.length > 1 ? 's' : ''}.`;
}

async function sendOnlinePosition() {
  positionRequestPending = true;
  lastPositionSent = Date.now();
  try {
    await lobbyRequest('/api/position', {
      id: onlineClient.id,
      position: { x: player.x, z: player.z, health: player.health, angle: player.angle }
    });
  } catch (error) {
    setLobbyMessage(error.message);
  } finally {
    positionRequestPending = false;
  }
}

let camera = { x: 0, z: -8, yaw: 0, pitch: .31 };
function project(x, y, z) {
  const dx = x - camera.x, dz = z - camera.z;
  const c = Math.cos(camera.yaw), s = Math.sin(camera.yaw);
  const right = dx * c - dz * s;
  const forward = dx * s + dz * c;
  const depth = forward;
  if (depth < 12) return null;
  const focal = Math.min(innerWidth, innerHeight) * .95;
  const horizon = innerHeight * .38;
  const cameraHeight = 50;
  return {
    x: innerWidth / 2 + right * focal / depth,
    y: horizon + (cameraHeight - y) * focal / depth,
    scale: focal / depth,
    depth
  };
}

function polygon(points, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
  ctx.fill();
}

function drawGround() {
  const horizon = innerHeight * .38;
  ctx.fillStyle = '#eaf7f9';
  ctx.fillRect(0, horizon, innerWidth, innerHeight - horizon);
  const centerX = innerWidth / 2;
  polygon([
    {x:centerX-18,y:horizon},{x:centerX+18,y:horizon},
    {x:innerWidth*.7,y:innerHeight},{x:innerWidth*.3,y:innerHeight}
  ], '#d7e9ec');

  ctx.save();
  for (let i = 0; i < 130; i++) {
    const x = ((i * 371) % (WORLD * 2)) - WORLD;
    const z = ((i * 719) % (WORLD * 2)) - WORLD;
    const p = project(x, .05, z);
    if (!p || p.x < -10 || p.x > innerWidth + 10 || p.y < -10 || p.y > innerHeight + 10) continue;
    ctx.globalAlpha = .25;
    ctx.fillStyle = i % 2 ? '#a7dce9' : '#fff';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, Math.max(1, p.scale * 3), Math.max(1, p.scale * 1.3), .2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawMountains() {
  const horizon = innerHeight * .38;
  const peaks = [
    {x:0, y:80}, {x:.15, y:50}, {x:.27, y:115}, {x:.43, y:34},
    {x:.58, y:100}, {x:.74, y:42}, {x:.9, y:110}, {x:1, y:55}
  ];
  polygon(
    [{x:0,y:horizon}, ...peaks.map(p => ({x:innerWidth*p.x,y:horizon-p.y})), {x:innerWidth,y:horizon}],
    '#a6c8d2'
  );
  for (const peak of peaks.slice(1, -1)) {
    polygon([
      {x:innerWidth*peak.x,y:horizon-peak.y},
      {x:innerWidth*peak.x-26,y:horizon-peak.y+34},
      {x:innerWidth*peak.x+26,y:horizon-peak.y+34}
    ], '#f5fcff');
  }
}

function drawTree(prop) {
  const base = project(prop.x, 0, prop.z);
  const top = project(prop.x, 11 * prop.size, prop.z);
  if (!base || !top || base.x < -100 || base.x > innerWidth + 100 || base.y < -100 || base.y > innerHeight + 100) return;
  const w = Math.max(3, base.scale * 4.5 * prop.size);
  const h = Math.max(10, (base.y - top.y));
  ctx.fillStyle = '#79563b';
  ctx.fillRect(base.x - w * .17, base.y - h * .33, w * .34, h * .33);
  for (let tier = 0; tier < 3; tier++) {
    const y = top.y + h * tier * .23;
    const wide = w * (1.2 - tier * .19);
    polygon([{x:base.x,y:y-h*.32},{x:base.x-wide,y:y+h*.2},{x:base.x+wide,y:y+h*.2}], tier === 0 ? '#217d61' : '#168467');
    polygon([{x:base.x,y:y-h*.32},{x:base.x-wide,y:y+h*.2},{x:base.x,y:y+h*.08}], '#34ae81');
  }
  ctx.fillStyle = 'rgba(255,255,255,.92)';
  polygon([{x:base.x,y:top.y},{x:base.x-w*.36,y:top.y+h*.18},{x:base.x+w*.36,y:top.y+h*.18}], '#f5ffff');
}

function drawCabin(prop) {
  const p = project(prop.x, 0, prop.z);
  const top = project(prop.x, 7 * prop.size, prop.z);
  if (!p || !top || p.x < -150 || p.x > innerWidth + 150 || p.y < -200 || p.y > innerHeight + 100) return;
  const scale = p.scale * prop.size;
  const w = Math.max(8, scale * 8), h = Math.max(8, p.y - top.y);
  const skew = w * .28;
  polygon([{x:p.x-w,y:p.y-h*.7},{x:p.x-skew,y:p.y-h},{x:p.x+skew,y:p.y-h*.92},{x:p.x+w,y:p.y-h*.65},{x:p.x+w,y:p.y},{x:p.x-w,y:p.y}], prop.color);
  polygon([{x:p.x-w,y:p.y-h*.7},{x:p.x-skew,y:p.y-h},{x:p.x+skew,y:p.y-h*.92},{x:p.x+skew,y:p.y-h*.68},{x:p.x-w,y:p.y-h*.45}], '#f4fbff');
  polygon([{x:p.x+skew,y:p.y-h*.92},{x:p.x+w,y:p.y-h*.65},{x:p.x+w,y:p.y},{x:p.x+skew,y:p.y-h*.26}], '#8c553f');
  ctx.fillStyle = '#ffe8a8';
  ctx.fillRect(p.x-w*.55, p.y-h*.5, Math.max(2, w*.23), Math.max(3, h*.22));
}

function drawBus(prop) {
  const p = project(prop.x, 0, prop.z);
  if (!p || p.x < -260 || p.x > innerWidth + 260 || p.y < -100 || p.y > innerHeight + 100) return;
  const scale = p.scale * 1.15;
  const w = Math.max(16, 14 * scale), h = Math.max(12, 4.7 * scale);
  const x = p.x, y = p.y;
  polygon([{x:x-w,y:y-h*.55},{x:x-w*.68,y:y-h},{x:x+w*.85,y:y-h},{x:x+w,y:y-h*.6},{x:x+w,y:y},{x:x-w,y:y}], '#ed5d57');
  polygon([{x:x-w*.68,y:y-h},{x:x+w*.85,y:y-h},{x:x+w*.85,y:y-h*.77},{x:x-w*.68,y:y-h*.77}], '#fff6db');
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = '#75d9ed';
    ctx.fillRect(x-w*.55+i*w*.37, y-h*.69, w*.25, h*.3);
  }
  ctx.fillStyle = '#fdd55f';
  ctx.beginPath();
  ctx.arc(x-w*.5, y, Math.max(2, h*.18), 0, Math.PI*2);
  ctx.arc(x+w*.5, y, Math.max(2, h*.18), 0, Math.PI*2);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = `bold ${Math.max(7, h*.2)}px Arial`;
  ctx.textAlign = 'center';
  ctx.fillText('FROST FEST', x, y-h*.81);
  ctx.textAlign = 'left';
}

function drawChest(chest) {
  const base = project(chest.x, 0, chest.z);
  const top = project(chest.x, 3.2, chest.z);
  if (!base || !top || base.x < -100 || base.x > innerWidth + 100 || base.y < -100 || base.y > innerHeight + 80) return;
  const scale = base.scale;
  const w = Math.max(6, scale * 5.2);
  const h = Math.max(5, base.y - top.y);
  if (!chest.opened) {
    ctx.save();
    ctx.globalAlpha = .2 + Math.sin(elapsed * 3 + chest.x) * .08;
    ctx.fillStyle = '#ffd56d';
    ctx.beginPath();
    ctx.ellipse(base.x, base.y - h * .5, w * 1.6, h * .9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const bodyColor = chest.opened ? '#554b3b' : '#9d6239';
  polygon([
    {x:base.x-w,y:base.y-h*.55},{x:base.x+w,y:base.y-h*.55},
    {x:base.x+w,y:base.y},{x:base.x-w,y:base.y}
  ], bodyColor);
  polygon([
    {x:base.x-w,y:base.y-h*.55},{x:base.x-w*.72,y:base.y-h},
    {x:base.x+w*.72,y:base.y-h},{x:base.x+w,y:base.y-h*.55}
  ], chest.opened ? '#6d573f' : '#bd8145');
  ctx.fillStyle = chest.opened ? '#6c6558' : '#f6cf67';
  ctx.fillRect(base.x-w*.14, base.y-h*.62, Math.max(2,w*.28), Math.max(3,h*.37));
  ctx.fillStyle = 'rgba(255,255,255,.55)';
  ctx.fillRect(base.x-w*.7, base.y-h*.43, Math.max(2,w*.12), Math.max(2,h*.2));
}

function drawCharacter(actor, isPlayer) {
  const foot = project(actor.x, 0, actor.z);
  const head = project(actor.x, isPlayer ? 5.2 : 4.7, actor.z);
  if (!foot || !head || foot.x < -120 || foot.x > innerWidth+120 || foot.y < -140 || foot.y > innerHeight+100) return;
  const height = Math.max(2, foot.y - head.y);
  const width = Math.max(5, height * .32);
  const color = isPlayer ? skins[selectedSkin].color : actor.color;
  ctx.fillStyle = 'rgba(23,54,69,.2)';
  ctx.beginPath();
  ctx.ellipse(foot.x, foot.y, width*.85, width*.28, 0, 0, Math.PI*2);
  ctx.fill();
  polygon([{x:foot.x-width*.45,y:foot.y-height*.37},{x:foot.x+width*.45,y:foot.y-height*.37},{x:foot.x+width*.38,y:foot.y-height*.08},{x:foot.x-width*.38,y:foot.y-height*.08}], '#243c51');
  polygon([{x:foot.x-width*.72,y:foot.y-height*.78},{x:foot.x+width*.72,y:foot.y-height*.78},{x:foot.x+width*.55,y:foot.y-height*.33},{x:foot.x-width*.55,y:foot.y-height*.33}], color);
  ctx.fillStyle = '#ffd2aa';
  ctx.beginPath();
  ctx.ellipse(foot.x, foot.y-height*.88, width*.39, height*.105, 0, 0, Math.PI*2);
  ctx.fill();
  ctx.fillStyle = isPlayer ? skins[selectedSkin].light : '#e8faff';
  ctx.beginPath();
  ctx.arc(foot.x, foot.y-height*.98, width*.45, Math.PI, Math.PI*2);
  ctx.fill();
  ctx.fillStyle = '#26394b';
  ctx.fillRect(foot.x+width*.22, foot.y-height*.68, width*1.25, Math.max(2, width*.17));
  ctx.fillStyle = '#baf5ff';
  ctx.fillRect(foot.x+width*1.3, foot.y-height*.69, Math.max(2,width*.2), Math.max(2,width*.19));
  if (!isPlayer && actor.name) {
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${Math.max(9, width * .55)}px Arial`;
    ctx.textAlign = 'center';
    ctx.fillText(actor.name, foot.x, head.y - 14);
    ctx.textAlign = 'left';
  }
  if (!isPlayer) {
    ctx.fillStyle = 'rgba(8,29,56,.85)';
    ctx.fillRect(foot.x-width, head.y-8, width*2, 4);
    ctx.fillStyle = '#6ce39d';
    ctx.fillRect(foot.x-width, head.y-8, width*2*Math.max(0,actor.health)/100, 4);
  }
}

function draw() {
  const sky = ctx.createLinearGradient(0, 0, 0, innerHeight);
  sky.addColorStop(0, '#61b5df');
  sky.addColorStop(.55, '#c6e8f0');
  sky.addColorStop(.56, '#edf8fa');
  sky.addColorStop(1, '#d6edf0');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, innerWidth, innerHeight);
  for (let i = 0; i < 4; i++) {
    const x = ((i*357 + 70) % (innerWidth+300)) - 120;
    ctx.fillStyle = 'rgba(255,255,255,.72)';
    ctx.beginPath();
    ctx.ellipse(x, innerHeight*.38 + (i%2)*30, 85, 18, 0, 0, Math.PI*2);
    ctx.ellipse(x+40, innerHeight*.38+ (i%2)*30-8, 52, 23, 0, 0, Math.PI*2);
    ctx.fill();
  }
  if (!player) return;
  const yaw = player.angle;
  camera.yaw = yaw;
  camera.x = player.x - Math.sin(yaw) * 150;
  camera.z = player.z - Math.cos(yaw) * 150;
  drawMountains();
  drawGround();
  const drawables = worldProps.map(prop => ({...prop, distance: Math.hypot(prop.x-player.x,prop.z-player.z)}))
    .concat(enemies.map(enemy => ({...enemy,kind:'enemy',distance:Math.hypot(enemy.x-player.x,enemy.z-player.z)})))
    .concat(onlineTeammate?.position ? [{
      ...onlineTeammate.position,
      name: onlineTeammate.name,
      color: '#62e4ed',
      kind: 'teammate',
      distance: Math.hypot(onlineTeammate.position.x-player.x, onlineTeammate.position.z-player.z)
    }] : [])
    .sort((a,b) => b.distance-a.distance);
  for (const object of drawables) {
    if (object.kind === 'pine') drawTree(object);
    else if (object.kind === 'cabin' || object.kind === 'townhall') drawCabin({...object, color:object.color||'#5e8997'});
    else if (object.kind === 'bus') drawBus(object);
    else if (object.kind === 'chest') drawChest(object);
    else if (object.kind === 'enemy' || object.kind === 'teammate') drawCharacter(object, false);
  }
  drawCharacter(player, true);
  for (const bullet of bullets) {
    const p = project(bullet.x, 1.2, bullet.z);
    if (!p) continue;
    ctx.fillStyle = bullet.enemy ? '#ff8b67' : '#fff3a7';
    ctx.beginPath();
    ctx.arc(p.x,p.y,Math.max(2,p.scale*1.5),0,Math.PI*2);
    ctx.fill();
  }
  for (const particle of particles) {
    const p = project(particle.x, .7, particle.z);
    if (!p) continue;
    ctx.globalAlpha = Math.min(1,particle.life*2);
    ctx.fillStyle = particle.color;
    ctx.beginPath();
    ctx.arc(p.x,p.y,Math.max(1,p.scale*1.3),0,Math.PI*2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(255,255,255,.9)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(innerWidth/2-9, innerHeight*.72);
  ctx.lineTo(innerWidth/2+9, innerHeight*.72);
  ctx.moveTo(innerWidth/2, innerHeight*.72-9);
  ctx.lineTo(innerWidth/2, innerHeight*.72+9);
  ctx.stroke();
}

function loop(timestamp) {
  const dt = Math.min(.033, (timestamp-last)/1000 || 0);
  last = timestamp;
  update(dt);
  draw();
  requestAnimationFrame(loop);

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}
requestAnimationFrame(loop);
