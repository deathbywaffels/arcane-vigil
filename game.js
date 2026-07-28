(() => {
  'use strict';

  // ---------- Constants ----------
  const CANVAS_W = 960;
  const CANVAS_H = 600;
  const GROUND_Y = 500;
  const PLAYER_MIN_X = 30;
  const PLAYER_MAX_X = 930;
  const GRAVITY = 0.55;
  const JUMP_VY = -11.5;
  const PLAYER_RADIUS = 16;

  const BASE_MAX_HP = 100;
  const BASE_MOVE_SPEED = 4.2;
  const BASE_DAMAGE = 10;
  const BASE_ATTACK_COOLDOWN = 380; // ms
  const BASE_PROJECTILE_SPEED = 9.5;
  const SAVE_KEY = 'arcaneVigilSave';

  // ---------- Utility ----------
  const rand = (min, max) => Math.random() * (max - min) + min;
  const randInt = (min, max) => Math.floor(rand(min, max + 1));
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);
  const now = () => performance.now();

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = randInt(0, i);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function pickN(arr, n) {
    return shuffle(arr).slice(0, n);
  }

  // ---------- Weapons ----------
  const WEAPONS = {
    default: {
      key: 'default', name: 'Apprentice Staff',
      desc: 'Balanced bolts. No frills.',
      cost: 0, dmgMult: 1, speedMult: 1, behavior: 'straight',
    },
    autoaim: {
      key: 'autoaim', name: 'Seeker Staff',
      desc: 'Bolts home in on the nearest foe, but hit much softer.',
      cost: 40, dmgMult: 0.5, speedMult: 1, behavior: 'homing',
    },
    explosive: {
      key: 'explosive', name: 'Blast Staff',
      desc: 'Bolts explode on impact, but fly much slower.',
      cost: 60, dmgMult: 1, speedMult: 0.48, behavior: 'explosive',
    },
    ice: {
      key: 'ice', name: 'Frost Staff',
      desc: 'Bolts freeze enemies solid on hit, but hit a little softer.',
      cost: 60, dmgMult: 0.8, speedMult: 1, behavior: 'freeze',
    },
  };

  // ---------- Permanent hub upgrades ----------
  const UPGRADES = {
    vigor: { key: 'vigor', name: 'Vigor', desc: '+20 starting Max HP', baseCost: 15, growth: 12, max: 5 },
    prospector: { key: 'prospector', name: 'Prospector', desc: '+15% Blue Essence from bosses', baseCost: 20, growth: 16, max: 3 },
    warmup: { key: 'warmup', name: 'Warm-Up', desc: '+8% starting Attack Speed', baseCost: 20, growth: 16, max: 3 },
  };

  function upgradeCost(def, level) {
    return def.baseCost + def.growth * level;
  }

  // ---------- Level-up choice pools ----------
  const NORMAL_CHOICES = [
    { id: 'vitality', tier: 'normal', icon: '❤', name: 'Vitality', desc: '+20 Max HP, heal 20', apply: (p) => { p.maxHp += 20; p.hp = Math.min(p.maxHp, p.hp + 20); } },
    { id: 'power', tier: 'normal', icon: '⚡', name: 'Power', desc: '+20% Damage', apply: (p) => { p.damageMult *= 1.2; } },
    { id: 'haste', tier: 'normal', icon: '⏱', name: 'Haste', desc: '+20% Attack Speed', apply: (p) => { p.attackSpeedMult *= 1.2; } },
    { id: 'swift', tier: 'normal', icon: '👟', name: 'Swiftness', desc: '+15% Move Speed', apply: (p) => { p.moveSpeed *= 1.15; } },
    { id: 'bolt', tier: 'normal', icon: '✦', name: 'Extra Bolt', desc: '+1 Projectile per shot', apply: (p) => { p.projectileCount += 1; } },
    { id: 'pierce', tier: 'perk', icon: '➹', name: 'Piercing Shots', desc: 'Bolts pierce +1 enemy', apply: (p) => { p.pierce += 1; } },
    { id: 'vampiric', tier: 'perk', icon: '🩸', name: 'Vampiric Touch', desc: 'Heal for 3% of damage dealt', apply: (p) => { p.lifesteal += 0.03; } },
  ];

  const ULTIMATE_CHOICES = [
    { id: 'overload', tier: 'ultimate', icon: '☄', name: 'Arcane Overload', desc: '+40% Damage, +40% Attack Speed', apply: (p) => { p.damageMult *= 1.4; p.attackSpeedMult *= 1.4; } },
    { id: 'fortress', tier: 'ultimate', icon: '🛡', name: 'Fortress', desc: '+60% Max HP, +10 Armor', apply: (p) => { p.maxHp = Math.round(p.maxHp * 1.6); p.hp = p.maxHp; p.armor += 10; } },
    { id: 'twincast', tier: 'ultimate', icon: '✦✦', name: 'Twin Cast', desc: '+2 Projectiles per shot', apply: (p) => { p.projectileCount += 2; } },
    { id: 'chain', tier: 'ultimate', icon: '⛓', name: 'Chain Lightning', desc: 'Shots have a 30% chance to arc to a second foe', apply: (p) => { p.chainChance = Math.min(1, p.chainChance + 0.3); } },
  ];

  // ---------- Enemy types ----------
  const ENEMY_DEFS = {
    grunt: { hp: 30, speed: 1.35, size: 26, color: '#a3524a', damage: 10, kind: 'seek' },
    runner: { hp: 16, speed: 2.7, size: 19, color: '#c2793a', damage: 6, kind: 'seek' },
    brute: { hp: 95, speed: 0.78, size: 38, color: '#5a4a7a', damage: 18, kind: 'seek' },
    shooter: { hp: 24, speed: 1.05, size: 22, color: '#3a7a8a', damage: 8, kind: 'shooter', keepDistance: 170, fireCooldown: 1800 },
  };

  // ---------- DOM ----------
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const hud = document.getElementById('hud');
  const hpFill = document.getElementById('hud-hp-fill');
  const hpText = document.getElementById('hud-hp-text');
  const waveText = document.getElementById('hud-wave');
  const sessionEssenceEl = document.getElementById('hud-session-essence-value');
  const topbarEssenceEl = document.getElementById('topbar-essence-value');

  const hubScreen = document.getElementById('hub-screen');
  const weaponListEl = document.getElementById('weapon-list');
  const upgradeListEl = document.getElementById('upgrade-list');
  const startRunBtn = document.getElementById('start-run-btn');

  const levelupScreen = document.getElementById('levelup-screen');
  const levelupChoicesEl = document.getElementById('levelup-choices');
  const levelupSub = document.getElementById('levelup-sub');

  const gameoverScreen = document.getElementById('gameover-screen');
  const gameoverStats = document.getElementById('gameover-stats');
  const returnHubBtn = document.getElementById('return-hub-btn');

  // ---------- Save data ----------
  function defaultSave() {
    return {
      essence: 0,
      weapons: { default: true, autoaim: false, explosive: false, ice: false },
      selectedWeapon: 'default',
      upgrades: { vigor: 0, prospector: 0, warmup: 0 },
    };
  }

  function loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return defaultSave();
      const parsed = JSON.parse(raw);
      const base = defaultSave();
      return {
        essence: typeof parsed.essence === 'number' ? parsed.essence : 0,
        weapons: Object.assign(base.weapons, parsed.weapons),
        selectedWeapon: parsed.selectedWeapon || 'default',
        upgrades: Object.assign(base.upgrades, parsed.upgrades),
      };
    } catch (e) {
      return defaultSave();
    }
  }

  function writeSave() {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  }

  let save = loadSave();

  // ---------- Game state ----------
  let gameState = 'hub'; // 'hub' | 'playing' | 'levelup' | 'gameover'
  let transitioning = false;

  const input = { left: false, right: false, jumpQueued: false };
  const mouse = { x: CANVAS_W / 2, y: CANVAS_H / 2, down: false };

  let player = null;
  let enemies = [];
  let projectiles = [];
  let enemyProjectiles = [];
  let arcs = []; // visual chain-lightning flashes
  let particles = [];

  let wave = 1;
  let spawnQueue = [];
  let spawnTimer = 0;
  let sessionEssence = 0;
  let lastFrameTime = 0;

  function makePlayer() {
    const weaponKey = save.weapons[save.selectedWeapon] ? save.selectedWeapon : 'default';
    const maxHp = BASE_MAX_HP + save.upgrades.vigor * 20;
    return {
      x: CANVAS_W / 2,
      y: GROUND_Y,
      vy: 0,
      jumping: false,
      maxHp,
      hp: maxHp,
      moveSpeed: BASE_MOVE_SPEED,
      damageMult: 1,
      attackSpeedMult: 1 + save.upgrades.warmup * 0.08,
      projectileCount: 1,
      pierce: 0,
      lifesteal: 0,
      armor: 0,
      chainChance: 0,
      weapon: weaponKey,
      lastShotAt: 0,
      facing: 1,
    };
  }

  // ---------- Hub rendering ----------
  function renderHub() {
    topbarEssenceEl.textContent = save.essence;

    weaponListEl.innerHTML = '';
    Object.values(WEAPONS).forEach((w) => {
      const unlocked = !!save.weapons[w.key];
      const selected = save.selectedWeapon === w.key;
      const card = document.createElement('div');
      card.className = 'option-card' + (selected ? ' selected' : '') + (!unlocked ? ' locked' : '');
      const affordable = save.essence >= w.cost;
      card.innerHTML = `
        <div class="option-info">
          <span class="option-name">${w.name}</span>
          <span class="option-desc">${w.desc}</span>
        </div>
        <div class="option-cost ${unlocked ? '' : affordable ? 'affordable' : ''}">${unlocked ? (selected ? 'Selected' : 'Select') : `◆ ${w.cost}`}</div>
      `;
      card.addEventListener('click', () => {
        if (unlocked) {
          save.selectedWeapon = w.key;
          writeSave();
          renderHub();
        } else if (save.essence >= w.cost) {
          save.essence -= w.cost;
          save.weapons[w.key] = true;
          save.selectedWeapon = w.key;
          writeSave();
          renderHub();
        }
      });
      weaponListEl.appendChild(card);
    });

    upgradeListEl.innerHTML = '';
    Object.values(UPGRADES).forEach((u) => {
      const level = save.upgrades[u.key] || 0;
      const maxed = level >= u.max;
      const cost = upgradeCost(u, level);
      const affordable = !maxed && save.essence >= cost;
      const card = document.createElement('div');
      card.className = 'option-card' + (maxed ? ' locked' : '');
      card.innerHTML = `
        <div class="option-info">
          <span class="option-name">${u.name} ${level > 0 ? `(Lv ${level}/${u.max})` : ''}</span>
          <span class="option-desc">${u.desc}</span>
        </div>
        <div class="option-cost ${maxed ? 'maxed' : affordable ? 'affordable' : ''}">${maxed ? 'MAX' : `◆ ${cost}`}</div>
      `;
      if (!maxed) {
        card.addEventListener('click', () => {
          if (save.essence >= cost) {
            save.essence -= cost;
            save.upgrades[u.key] = level + 1;
            writeSave();
            renderHub();
          }
        });
      }
      upgradeListEl.appendChild(card);
    });
  }

  function showHub() {
    gameState = 'hub';
    hud.classList.add('hidden');
    levelupScreen.classList.add('hidden');
    gameoverScreen.classList.add('hidden');
    hubScreen.classList.remove('hidden');
    renderHub();
  }

  // ---------- Run lifecycle ----------
  function startRun() {
    player = makePlayer();
    enemies = [];
    projectiles = [];
    enemyProjectiles = [];
    arcs = [];
    particles = [];
    wave = 1;
    sessionEssence = 0;
    transitioning = false;

    hubScreen.classList.add('hidden');
    gameoverScreen.classList.add('hidden');
    levelupScreen.classList.add('hidden');
    hud.classList.remove('hidden');

    buildWave(wave);
    gameState = 'playing';
  }

  function buildWave(n) {
    spawnQueue = [];
    if (n % 5 === 0) {
      spawnQueue.push('boss');
      const adds = Math.min(4, Math.floor(n / 5) - 1);
      for (let i = 0; i < adds; i++) spawnQueue.push('grunt');
    } else {
      const count = 4 + n;
      const pool = ['grunt'];
      if (n >= 3) pool.push('runner');
      if (n >= 5) pool.push('brute');
      if (n >= 7) pool.push('shooter');
      for (let i = 0; i < count; i++) {
        spawnQueue.push(pool[randInt(0, pool.length - 1)]);
      }
    }
    spawnQueue = shuffle(spawnQueue);
    spawnTimer = 0;
    waveText.textContent = (n % 5 === 0) ? `Wave ${n} — Boss` : `Wave ${n}`;
  }

  function spawnEnemy(typeKey) {
    if (typeKey === 'boss') {
      const bossIndex = Math.floor(wave / 5);
      enemies.push({
        type: 'boss',
        x: clamp(rand(150, CANVAS_W - 150), PLAYER_MIN_X, PLAYER_MAX_X),
        y: -50,
        size: 64,
        hp: 220 + bossIndex * 160,
        maxHp: 220 + bossIndex * 160,
        speed: 0.7,
        damage: 22 + bossIndex * 4,
        color: '#c026d3',
        kind: 'boss',
        lastFiredAt: 0,
        fireCooldown: 1500,
        lastHitPlayerAt: 0,
        frozenUntil: 0,
        flashUntil: 0,
      });
      return;
    }
    const def = ENEMY_DEFS[typeKey];
    const hpMult = 1 + (wave - 1) * 0.1;
    const dmgMult = 1 + (wave - 1) * 0.05;
    enemies.push({
      type: typeKey,
      x: clamp(rand(40, CANVAS_W - 40), 20, CANVAS_W - 20),
      y: -30,
      size: def.size,
      hp: def.hp * hpMult,
      maxHp: def.hp * hpMult,
      speed: def.speed,
      damage: def.damage * dmgMult,
      color: def.color,
      kind: def.kind,
      keepDistance: def.keepDistance || 0,
      fireCooldown: def.fireCooldown || 0,
      lastFiredAt: 0,
      lastHitPlayerAt: 0,
      frozenUntil: 0,
      flashUntil: 0,
    });
  }

  function endRun() {
    gameState = 'gameover';
    save.essence += sessionEssence;
    writeSave();
    gameoverStats.textContent = `Survived to wave ${wave} · Earned ◆ ${sessionEssence} Blue Essence`;
    hud.classList.add('hidden');
    gameoverScreen.classList.remove('hidden');
  }

  // ---------- Level up ----------
  function triggerLevelUp() {
    if (transitioning) return;
    transitioning = true;
    gameState = 'levelup';

    const guaranteedUltimate = wave % 5 === 0;
    const rollUltimate = guaranteedUltimate || Math.random() < 0.2;

    const normalPicks = pickN(NORMAL_CHOICES, rollUltimate ? 2 : 3);
    const choices = rollUltimate
      ? [...normalPicks, pickN(ULTIMATE_CHOICES, 1)[0]]
      : normalPicks;
    const finalChoices = shuffle(choices);

    levelupSub.textContent = guaranteedUltimate
      ? 'A guaranteed ultimate awaits.'
      : 'Choose an upgrade';

    levelupChoicesEl.innerHTML = '';
    finalChoices.forEach((choice) => {
      const card = document.createElement('div');
      card.className = 'choice-card' + (choice.tier === 'ultimate' ? ' ultimate' : '');
      card.innerHTML = `
        <span class="choice-tier">${choice.tier === 'ultimate' ? 'Ultimate' : choice.tier === 'perk' ? 'Perk' : 'Upgrade'}</span>
        <span class="choice-icon">${choice.icon}</span>
        <span class="choice-name">${choice.name}</span>
        <span class="choice-desc">${choice.desc}</span>
      `;
      card.addEventListener('click', () => {
        choice.apply(player);
        wave += 1;
        buildWave(wave);
        levelupScreen.classList.add('hidden');
        gameState = 'playing';
        transitioning = false;
      });
      levelupChoicesEl.appendChild(card);
    });

    levelupScreen.classList.remove('hidden');
  }

  // ---------- Combat ----------
  function currentWeapon() {
    return WEAPONS[player.weapon] || WEAPONS.default;
  }

  function fireShot() {
    const weapon = currentWeapon();
    const baseAngle = Math.atan2(mouse.y - player.y, mouse.x - player.x);
    const count = player.projectileCount;
    const spreadStep = 0.11;
    const startOffset = -((count - 1) / 2) * spreadStep;

    for (let i = 0; i < count; i++) {
      const angle = baseAngle + startOffset + i * spreadStep;
      const speed = BASE_PROJECTILE_SPEED * weapon.speedMult;
      projectiles.push({
        x: player.x,
        y: player.y - 22,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        damage: BASE_DAMAGE * player.damageMult * weapon.dmgMult,
        pierceLeft: player.pierce,
        hitSet: new Set(),
        behavior: weapon.behavior,
        radius: 6,
      });
    }
  }

  function findNearestEnemy(x, y, exclude) {
    let best = null;
    let bestDist = Infinity;
    for (const e of enemies) {
      if (e === exclude) continue;
      const d = dist(x, y, e.x, e.y);
      if (d < bestDist) {
        bestDist = d;
        best = e;
      }
    }
    return best;
  }

  function spawnParticles(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const angle = rand(0, Math.PI * 2);
      const speed = rand(1, 4);
      particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 1,
        color,
      });
    }
  }

  function damageEnemy(enemy, amount, fromChain) {
    enemy.hp -= amount;
    enemy.flashUntil = now() + 90;
    player.hp = Math.min(player.maxHp, player.hp + amount * player.lifesteal);

    if (!fromChain && player.chainChance > 0 && Math.random() < player.chainChance) {
      const target = findNearestEnemy(enemy.x, enemy.y, enemy);
      if (target && dist(enemy.x, enemy.y, target.x, target.y) < 170) {
        arcs.push({ x1: enemy.x, y1: enemy.y, x2: target.x, y2: target.y, expiresAt: now() + 120 });
        damageEnemy(target, amount * 0.5, true);
      }
    }

    if (enemy.hp <= 0) {
      killEnemy(enemy);
    }
  }

  function killEnemy(enemy) {
    enemy.dead = true;
    spawnParticles(enemy.x, enemy.y, enemy.color, enemy.kind === 'boss' ? 26 : 10);
    if (enemy.kind === 'boss') {
      const bossIndex = Math.floor(wave / 5);
      const award = Math.round((25 + bossIndex * 10) * (1 + save.upgrades.prospector * 0.15));
      sessionEssence += award;
    }
  }

  function explode(x, y, damage) {
    spawnParticles(x, y, '#fca5a5', 14);
    for (const e of enemies) {
      if (e.dead) continue;
      if (dist(x, y, e.x, e.y) <= 70) {
        damageEnemy(e, damage, true);
      }
    }
  }

  function resolveProjectileHit(proj, enemy) {
    proj.hitSet.add(enemy);
    damageEnemy(enemy, proj.damage, false);

    if (proj.behavior === 'freeze' && !enemy.dead) {
      enemy.frozenUntil = now() + 2500;
    }
    if (proj.behavior === 'explosive') {
      explode(proj.x, proj.y, proj.damage * 0.6);
    }
  }

  // ---------- Player damage ----------
  function playerTakeDamage(amount) {
    if (player.jumping) return; // dodged via jump i-frames
    const reduced = Math.max(1, amount - player.armor);
    player.hp -= reduced;
    if (player.hp <= 0) {
      player.hp = 0;
      endRun();
    }
  }

  // ---------- Update ----------
  function updatePlayer(dt) {
    let moveX = 0;
    if (input.left) moveX -= 1;
    if (input.right) moveX += 1;
    player.x = clamp(player.x + moveX * player.moveSpeed * dt, PLAYER_MIN_X, PLAYER_MAX_X);
    if (moveX !== 0) player.facing = moveX;

    if (input.jumpQueued && !player.jumping) {
      player.jumping = true;
      player.vy = JUMP_VY;
    }
    input.jumpQueued = false;

    if (player.jumping) {
      player.vy += GRAVITY * dt;
      player.y += player.vy * dt;
      if (player.y >= GROUND_Y) {
        player.y = GROUND_Y;
        player.vy = 0;
        player.jumping = false;
      }
    }

    const weapon = currentWeapon();
    const cooldown = BASE_ATTACK_COOLDOWN / player.attackSpeedMult;
    if (mouse.down && gameState === 'playing' && now() - player.lastShotAt >= cooldown) {
      fireShot();
      player.lastShotAt = now();
    }
  }

  let spawningPaused = false;

  function updateSpawning(dt) {
    if (spawningPaused) return;
    if (spawnQueue.length === 0) return;
    spawnTimer -= dt * 16.6667;
    if (spawnTimer <= 0) {
      const type = spawnQueue.shift();
      spawnEnemy(type);
      spawnTimer = type === 'boss' ? 0 : Math.max(220, 650 - wave * 12);
    }
  }

  function updateEnemies(dt) {
    const t = now();
    for (const e of enemies) {
      if (e.dead) continue;
      const frozen = t < e.frozenUntil;
      const speedMult = frozen ? 0.1 : 1;

      let targetX = player.x;
      let targetY = GROUND_Y - e.size / 2;

      if (e.kind === 'shooter' || e.kind === 'boss') {
        const keepDist = e.keepDistance || 130;
        const d = dist(e.x, e.y, targetX, targetY);
        if (d > keepDist) {
          const angle = Math.atan2(targetY - e.y, targetX - e.x);
          e.x += Math.cos(angle) * e.speed * speedMult * dt;
          e.y += Math.sin(angle) * e.speed * speedMult * dt;
        }
        if (t - e.lastFiredAt >= e.fireCooldown && !frozen) {
          e.lastFiredAt = t;
          const angle = Math.atan2(player.y - e.y, player.x - e.x);
          const speed = 5.2;
          enemyProjectiles.push({
            x: e.x, y: e.y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            damage: e.damage * 0.8,
            radius: 7,
          });
        }
      } else {
        const angle = Math.atan2(targetY - e.y, targetX - e.x);
        e.x += Math.cos(angle) * e.speed * speedMult * dt;
        e.y += Math.sin(angle) * e.speed * speedMult * dt;
      }

      e.x = clamp(e.x, 15, CANVAS_W - 15);

      const dPlayer = dist(e.x, e.y, player.x, player.y);
      if (dPlayer < (e.size / 2 + PLAYER_RADIUS) && t - e.lastHitPlayerAt > 550) {
        e.lastHitPlayerAt = t;
        playerTakeDamage(e.damage);
      }
    }
    enemies = enemies.filter((e) => !e.dead);
  }

  function updateProjectiles(dt) {
    for (const p of projectiles) {
      if (p.behavior === 'homing') {
        const target = findNearestEnemy(p.x, p.y);
        if (target) {
          const angle = Math.atan2(target.y - p.y, target.x - p.x);
          const speed = Math.hypot(p.vx, p.vy);
          p.vx = Math.cos(angle) * speed;
          p.vy = Math.sin(angle) * speed;
        }
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    for (const p of projectiles) {
      if (p.dead) continue;
      for (const e of enemies) {
        if (e.dead || p.hitSet.has(e)) continue;
        if (dist(p.x, p.y, e.x, e.y) < e.size / 2 + p.radius) {
          resolveProjectileHit(p, e);
          if (p.pierceLeft > 0) {
            p.pierceLeft -= 1;
          } else {
            p.dead = true;
          }
          break;
        }
      }
    }

    projectiles = projectiles.filter((p) => !p.dead && p.x > -20 && p.x < CANVAS_W + 20 && p.y > -20 && p.y < CANVAS_H + 20);
  }

  function updateEnemyProjectiles(dt) {
    for (const p of enemyProjectiles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (!p.dead && dist(p.x, p.y, player.x, player.y) < p.radius + PLAYER_RADIUS) {
        p.dead = true;
        playerTakeDamage(p.damage);
      }
    }
    enemyProjectiles = enemyProjectiles.filter((p) => !p.dead && p.x > -30 && p.x < CANVAS_W + 30 && p.y > -30 && p.y < CANVAS_H + 30);
  }

  function updateParticles(dt) {
    for (const pt of particles) {
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= 0.04 * dt;
    }
    particles = particles.filter((pt) => pt.life > 0);
  }

  function checkWaveClear() {
    if (transitioning || spawningPaused) return;
    if (spawnQueue.length === 0 && enemies.length === 0) {
      triggerLevelUp();
    }
  }

  function update(dt) {
    if (gameState !== 'playing') return;
    updatePlayer(dt);
    updateSpawning(dt);
    updateEnemies(dt);
    updateProjectiles(dt);
    updateEnemyProjectiles(dt);
    updateParticles(dt);
    checkWaveClear();
    updateHud();
  }

  function updateHud() {
    const pct = Math.max(0, (player.hp / player.maxHp) * 100);
    hpFill.style.width = pct + '%';
    hpText.textContent = `${Math.ceil(Math.max(0, player.hp))}/${player.maxHp}`;
    sessionEssenceEl.textContent = sessionEssence;
  }

  // ---------- Draw ----------
  function drawBackground() {
    ctx.fillStyle = '#0d0d18';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    const grad = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
    grad.addColorStop(0, 'rgba(139,92,246,0.05)');
    grad.addColorStop(1, 'rgba(96,165,250,0.02)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // ground band ("the little map")
    ctx.fillStyle = 'rgba(139,92,246,0.06)';
    ctx.fillRect(0, GROUND_Y - 30, CANVAS_W, 90);
    ctx.strokeStyle = 'rgba(183,148,246,0.25)';
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y + 20);
    ctx.lineTo(CANVAS_W, GROUND_Y + 20);
    ctx.stroke();
  }

  function drawPlayer() {
    const shadowScale = player.jumping ? Math.max(0.3, 1 - Math.abs(player.vy) / 20) : 1;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(player.x, GROUND_Y + 14, 16 * shadowScale, 5 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(player.x, player.y);
    if (player.jumping) ctx.globalAlpha = 0.85;

    ctx.fillStyle = '#b794f6';
    ctx.beginPath();
    ctx.arc(0, 0, PLAYER_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#e8e6f5';
    ctx.lineWidth = 2;
    ctx.stroke();

    // aim direction indicator
    const angle = Math.atan2(mouse.y - player.y, mouse.x - player.x);
    ctx.strokeStyle = '#e8e6f5';
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * 10, Math.sin(angle) * 10);
    ctx.lineTo(Math.cos(angle) * 22, Math.sin(angle) * 22);
    ctx.stroke();

    ctx.restore();
  }

  function drawEnemies() {
    const t = now();
    for (const e of enemies) {
      const flashing = t < e.flashUntil;
      const frozen = t < e.frozenUntil;
      ctx.fillStyle = flashing ? '#ffffff' : (frozen ? '#93c5fd' : e.color);
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.size / 2, 0, Math.PI * 2);
      ctx.fill();
      if (e.kind === 'boss') {
        ctx.strokeStyle = '#f0abfc';
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      // hp sliver above enemy
      const w = e.size;
      const hpPct = clamp(e.hp / e.maxHp, 0, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(e.x - w / 2, e.y - e.size / 2 - 10, w, 4);
      ctx.fillStyle = hpPct > 0.5 ? '#4ade80' : hpPct > 0.25 ? '#fbbf24' : '#f87171';
      ctx.fillRect(e.x - w / 2, e.y - e.size / 2 - 10, w * hpPct, 4);
    }
  }

  function drawBossBar() {
    const boss = enemies.find((e) => e.kind === 'boss');
    if (!boss) return;
    const barW = 400;
    const x = (CANVAS_W - barW) / 2;
    const y = 16;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(x, y, barW, 14);
    const pct = clamp(boss.hp / boss.maxHp, 0, 1);
    ctx.fillStyle = '#c026d3';
    ctx.fillRect(x, y, barW * pct, 14);
    ctx.strokeStyle = '#f0abfc';
    ctx.strokeRect(x, y, barW, 14);
  }

  function drawProjectiles() {
    ctx.fillStyle = '#93c5fd';
    for (const p of projectiles) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#f87171';
    for (const p of enemyProjectiles) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawArcs() {
    const t = now();
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 2;
    for (const a of arcs) {
      ctx.beginPath();
      ctx.moveTo(a.x1, a.y1);
      ctx.lineTo(a.x2, a.y2);
      ctx.stroke();
    }
    arcs = arcs.filter((a) => a.expiresAt > t);
  }

  function drawParticles() {
    for (const pt of particles) {
      ctx.globalAlpha = Math.max(0, pt.life);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function draw() {
    if (gameState !== 'playing' && gameState !== 'levelup') return;
    drawBackground();
    drawParticles();
    drawArcs();
    drawEnemies();
    drawProjectiles();
    drawPlayer();
    drawBossBar();
  }

  // ---------- Main loop ----------
  function loop(t) {
    if (!lastFrameTime) lastFrameTime = t;
    const dtMs = t - lastFrameTime;
    lastFrameTime = t;
    const dt = clamp(dtMs / 16.6667, 0, 3); // normalized to ~60fps steps, clamp to avoid spiral on tab-switch

    update(dt);
    draw();

    requestAnimationFrame(loop);
  }

  // ---------- Input wiring ----------
  window.addEventListener('keydown', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) {
      e.preventDefault();
    }
    if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') input.left = true;
    if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') input.right = true;
    if (e.key === ' ' || e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp') input.jumpQueued = true;
  });

  window.addEventListener('keyup', (e) => {
    if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') input.left = false;
    if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') input.right = false;
  });

  function updateMouseFromEvent(e) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = CANVAS_W / rect.width;
    const scaleY = CANVAS_H / rect.height;
    mouse.x = (e.clientX - rect.left) * scaleX;
    mouse.y = (e.clientY - rect.top) * scaleY;
  }

  canvas.addEventListener('mousemove', updateMouseFromEvent);
  canvas.addEventListener('mousedown', (e) => {
    updateMouseFromEvent(e);
    mouse.down = true;
  });
  window.addEventListener('mouseup', () => { mouse.down = false; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  startRunBtn.addEventListener('click', startRun);
  returnHubBtn.addEventListener('click', showHub);

  // ---------- Debug / test hook (harmless — client has no server authority anyway) ----------
  window.__av = {
    getState: () => ({
      gameState,
      wave,
      sessionEssence,
      transitioning,
      player: player && { x: player.x, y: player.y, hp: player.hp, maxHp: player.maxHp, jumping: player.jumping, weapon: player.weapon, projectileCount: player.projectileCount, pierce: player.pierce, damageMult: player.damageMult, attackSpeedMult: player.attackSpeedMult, chainChance: player.chainChance, lifesteal: player.lifesteal, armor: player.armor },
      enemies: enemies.map((e) => ({ type: e.type, x: e.x, y: e.y, hp: e.hp, maxHp: e.maxHp, kind: e.kind, testTag: e.testTag, frozenUntil: e.frozenUntil })),
      projectileCount: projectiles.length,
      spawnQueueLength: spawnQueue.length,
      save: JSON.parse(JSON.stringify(save)),
    }),
    killAllEnemies: () => { enemies.forEach((e) => damageEnemy(e, e.hp + 9999)); },
    clearSpawnQueue: () => { spawnQueue = []; },
    setPlayerPos: (x, y) => { if (player) { player.x = x; if (y !== undefined) player.y = y; } },
    forceWave: (n) => { if (gameState === 'playing') { enemies = []; spawnQueue = []; wave = n; buildWave(n); } },
    giveEssence: (n) => { save.essence += n; writeSave(); },
    resetSave: () => { save = defaultSave(); writeSave(); },
    damagePlayer: (n) => { if (player) { player.hp -= n; if (player.hp <= 0) { player.hp = 0; endRun(); } } },
    spawnEnemyAt: (type, x, y, testTag) => {
      spawnEnemy(type);
      const e = enemies[enemies.length - 1];
      e.x = x; e.y = y;
      if (testTag) e.testTag = testTag;
      return { x: e.x, y: e.y };
    },
    setPlayerWeapon: (key) => { if (player) player.weapon = key; },
    setPlayerPerk: (field, value) => { if (player) player[field] = value; },
    setSpawningPaused: (v) => { spawningPaused = v; },
  };

  // ---------- Boot ----------
  showHub();
  requestAnimationFrame(loop);
})();
