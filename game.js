(() => {
  'use strict';

  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const startScreen = document.getElementById('startScreen');
  const endScreen = document.getElementById('endScreen');
  const playButton = document.getElementById('playButton');
  const restartButton = document.getElementById('restartButton');
  const resultTitle = document.getElementById('resultTitle');
  const resultKicker = document.getElementById('resultKicker');
  const resultMessage = document.getElementById('resultMessage');
  const positionText = document.getElementById('positionText');
  const speedText = document.getElementById('speedText');
  const lapText = document.getElementById('lapText');
  const timerText = document.getElementById('timerText');
  const turboFill = document.getElementById('turboFill');

  const WORLD = { width: 3300, height: 2300 };
  const ROAD_WIDTH = 360;
  const TOTAL_LAPS = 3;
  const TAU = Math.PI * 2;
  const keys = { accelerate: false, left: false, right: false };

  const waypoints = [
    { x: 690, y: 1640 }, { x: 520, y: 1110 }, { x: 760, y: 560 }, { x: 1370, y: 390 },
    { x: 2190, y: 520 }, { x: 2720, y: 850 }, { x: 2830, y: 1350 }, { x: 2460, y: 1810 },
    { x: 1780, y: 1940 }, { x: 1110, y: 1840 }
  ];

  const turboZones = [
    { x: 2220, y: 575, radius: 150, angle: 1.88 },
    { x: 960, y: 1815, radius: 145, angle: -0.18 },
    { x: 2750, y: 1160, radius: 135, angle: 1.42 }
  ];

  const obstacles = [
    { x: 515, y: 1395, r: 26, type: 'cone' }, { x: 570, y: 1430, r: 26, type: 'cone' },
    { x: 1435, y: 575, r: 38, type: 'tire' }, { x: 1490, y: 590, r: 38, type: 'tire' },
    { x: 2385, y: 1665, r: 46, type: 'barrier' }, { x: 2315, y: 1720, r: 46, type: 'barrier' },
    { x: 1710, y: 1780, r: 34, type: 'tire' }, { x: 870, y: 655, r: 30, type: 'cone' }
  ];

  const startGrid = [
    { x: 760, y: 1670 }, { x: 700, y: 1735 }, { x: 825, y: 1755 }, { x: 650, y: 1810 }, { x: 785, y: 1845 }, { x: 910, y: 1810 }
  ];

  const colors = ['#2de2ff', '#ff3864', '#ffe74c', '#7cff6b', '#b388ff', '#ff9f1c'];
  const aiNames = ['Rayo', 'Nina', 'Bolt', 'Vega', 'Pixel'];

  let state = 'start';
  let lastTime = 0;
  let raceTime = 0;
  let cars = [];
  let player = null;
  let camera = { x: WORLD.width / 2, y: WORLD.height / 2 };
  let particles = [];
  let skidMarks = [];
  let finishOrder = [];
  let audio = null;

  function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function wrapAngle(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }
  function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

  function distanceToSegment(point, a, b) {
    const vx = b.x - a.x;
    const vy = b.y - a.y;
    const wx = point.x - a.x;
    const wy = point.y - a.y;
    const lengthSq = vx * vx + vy * vy;
    const t = lengthSq === 0 ? 0 : clamp((wx * vx + wy * vy) / lengthSq, 0, 1);
    const px = a.x + t * vx;
    const py = a.y + t * vy;
    return { distance: Math.hypot(point.x - px, point.y - py), t, projection: { x: px, y: py } };
  }

  function nearestTrackInfo(point) {
    let best = { distance: Infinity, segment: 0, t: 0, projection: waypoints[0] };
    for (let i = 0; i < waypoints.length; i += 1) {
      const a = waypoints[i];
      const b = waypoints[(i + 1) % waypoints.length];
      const info = distanceToSegment(point, a, b);
      if (info.distance < best.distance) {
        best = { distance: info.distance, segment: i, t: info.t, projection: info.projection };
      }
    }
    return best;
  }

  function isOnTrack(point) { return nearestTrackInfo(point).distance < ROAD_WIDTH * 0.49; }
  function formatTime(ms) {
    const minutes = Math.floor(ms / 60000).toString().padStart(2, '0');
    const seconds = Math.floor((ms % 60000) / 1000).toString().padStart(2, '0');
    const tenths = Math.floor((ms % 1000) / 100);
    return `${minutes}:${seconds}.${tenths}`;
  }

  function initAudio() {
    if (audio) return audio;
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return null;
    const context = new AudioContext();
    const master = context.createGain();
    master.gain.value = 0.18;
    master.connect(context.destination);

    const engineOsc = context.createOscillator();
    const engineGain = context.createGain();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 70;
    engineGain.gain.value = 0;
    engineOsc.connect(engineGain).connect(master);
    engineOsc.start();

    const musicOsc = context.createOscillator();
    const musicGain = context.createGain();
    musicOsc.type = 'triangle';
    musicOsc.frequency.value = 220;
    musicGain.gain.value = 0.015;
    musicOsc.connect(musicGain).connect(master);
    musicOsc.start();

    audio = {
      context, engineOsc, engineGain, musicOsc,
      setEngine(speed, boosting, drifting) {
        const now = context.currentTime;
        engineOsc.frequency.setTargetAtTime(65 + speed * 1.9 + (boosting ? 55 : 0), now, 0.04);
        engineGain.gain.setTargetAtTime(state === 'racing' ? 0.045 + speed / 4200 : 0, now, 0.08);
        musicOsc.frequency.setTargetAtTime(180 + Math.sin(now * 4) * 55 + (drifting ? 35 : 0), now, 0.1);
      },
      beep(kind) {
        const osc = context.createOscillator();
        const gain = context.createGain();
        osc.type = kind === 'crash' ? 'square' : 'sine';
        osc.frequency.value = kind === 'turbo' ? 740 : kind === 'drift' ? 280 : 95;
        gain.gain.value = kind === 'crash' ? 0.22 : 0.12;
        osc.connect(gain).connect(master);
        osc.start();
        gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + (kind === 'turbo' ? 0.32 : 0.18));
        osc.stop(context.currentTime + 0.35);
      }
    };
    return audio;
  }

  function createCar(index, isPlayer) {
    const grid = startGrid[index];
    return {
      id: isPlayer ? 'Você' : aiNames[index - 1], isPlayer, x: grid.x, y: grid.y, vx: 0, vy: 0,
      angle: -1.88, steerAngle: -1.88, speed: 0, width: 52, height: 86, color: colors[index],
      lap: 1, target: 1, progress: 0, finished: false, finishTime: 0, boost: 0, spin: 0, invulnerable: 0,
      aiPhase: Math.random() * TAU, aiSkill: isPlayer ? 1 : 0.86 + Math.random() * 0.22, aiOffset: isPlayer ? 0 : (Math.random() - 0.5) * 110,
      aiMistake: 0, aiMistakeCooldown: 1 + Math.random() * 4
    };
  }

  function resetRace() {
    cars = startGrid.map((_, index) => createCar(index, index === 0));
    player = cars[0];
    camera = { x: player.x, y: player.y };
    particles = [];
    skidMarks = [];
    finishOrder = [];
    raceTime = 0;
    state = 'racing';
    endScreen.classList.remove('is-visible');
    startScreen.classList.remove('is-visible');
  }

  function emitParticle(x, y, color, amount, spread = 1) {
    for (let i = 0; i < amount; i += 1) {
      const a = Math.random() * TAU;
      const s = (40 + Math.random() * 180) * spread;
      particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.3 + Math.random() * 0.55, maxLife: 0.85, size: 3 + Math.random() * 7, color });
    }
  }

  function updateProgress(car) {
    const next = waypoints[car.target];
    if (dist(car, next) < 150) {
      car.target = (car.target + 1) % waypoints.length;
      if (car.target === 1) car.lap += 1;
    }
    const track = nearestTrackInfo(car);
    car.progress = (car.lap - 1) * waypoints.length + track.segment + track.t;
    if (!car.finished && car.lap > TOTAL_LAPS) {
      car.finished = true;
      car.finishTime = raceTime;
      finishOrder.push(car);
      if (car.isPlayer || finishOrder.length === cars.length) finishRace();
    }
  }

  function handleTurbo(car, dt) {
    const activeZone = turboZones.find(zone => Math.hypot(car.x - zone.x, car.y - zone.y) < zone.radius);
    if (activeZone) {
      car.boost = Math.max(car.boost, 1.25);
      if (car.isPlayer && audio) audio.beep('turbo');
      emitParticle(car.x - Math.cos(car.angle) * 35, car.y - Math.sin(car.angle) * 35, 'rgba(80,235,255,0.85)', 2, 0.55);
    }
    car.boost = Math.max(0, car.boost - dt);
  }

  function collideObstacles(car) {
    if (car.invulnerable > 0) return;
    for (const obstacle of obstacles) {
      const d = Math.hypot(car.x - obstacle.x, car.y - obstacle.y);
      if (d < obstacle.r + 30) {
        const nx = (car.x - obstacle.x) / Math.max(d, 0.01);
        const ny = (car.y - obstacle.y) / Math.max(d, 0.01);
        car.vx += nx * 360;
        car.vy += ny * 360;
        car.speed *= -0.28;
        car.spin = (Math.random() > 0.5 ? 1 : -1) * (4.5 + Math.random() * 2.5);
        car.invulnerable = 0.8;
        emitParticle(car.x, car.y, 'rgba(255,202,58,0.95)', 20, 1.2);
        if (car.isPlayer && audio) audio.beep('crash');
        break;
      }
    }
  }

  function updatePlayer(car, dt) {
    const trackInfo = nearestTrackInfo(car);
    const offTrack = trackInfo.distance > ROAD_WIDTH * 0.48;
    const boost = car.boost > 0 ? 1.38 : 1;
    const controlPenalty = offTrack ? 0.54 : 1;
    const maxSpeed = (offTrack ? 365 : 585) * boost;
    const acceleration = (keys.accelerate ? 520 : 0) * boost * controlPenalty;
    const friction = keys.accelerate ? (offTrack ? 1.28 : 0.58) : (offTrack ? 2.15 : 1.18);
    const steerInput = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    const speedFactor = clamp(Math.abs(car.speed) / 260, 0.18, 1.35);

    car.speed += acceleration * dt;
    car.speed -= car.speed * friction * dt;
    car.speed = clamp(car.speed, -160, maxSpeed);
    car.angle += steerInput * (2.65 * speedFactor * controlPenalty) * dt;
    car.steerAngle = lerp(car.steerAngle, car.angle, 1 - Math.pow(0.001, dt));

    if (Math.abs(steerInput) > 0 && Math.abs(car.speed) > 210) {
      const side = steerInput * Math.sign(car.speed);
      car.vx += Math.cos(car.angle + Math.PI / 2) * side * 34 * dt;
      car.vy += Math.sin(car.angle + Math.PI / 2) * side * 34 * dt;
      if (Math.random() < 0.32) addSkid(car);
      if (audio && Math.random() < 0.018) audio.beep('drift');
    }
  }

  function updateAI(car, dt) {
    const target = waypoints[car.target];
    car.aiMistakeCooldown -= dt;
    if (car.aiMistakeCooldown <= 0) {
      car.aiMistake = Math.random() < 0.33 ? (Math.random() - 0.5) * 260 : 0;
      car.aiMistakeCooldown = 1.8 + Math.random() * 4.8;
    }
    car.aiMistake = lerp(car.aiMistake, 0, dt * 0.55);
    const wobble = Math.sin(raceTime / 600 + car.aiPhase) * 56 + car.aiOffset + car.aiMistake;
    const previous = waypoints[(car.target - 1 + waypoints.length) % waypoints.length];
    const tangent = Math.atan2(target.y - previous.y, target.x - previous.x);
    const aim = { x: target.x + Math.cos(tangent + Math.PI / 2) * wobble, y: target.y + Math.sin(tangent + Math.PI / 2) * wobble };
    const desired = Math.atan2(aim.y - car.y, aim.x - car.x);
    const turn = clamp(wrapAngle(desired - car.angle), -1, 1);
    const trackInfo = nearestTrackInfo(car);
    const offTrack = trackInfo.distance > ROAD_WIDTH * 0.48;
    const boost = car.boost > 0 ? 1.3 : 1;
    const desiredSpeed = (offTrack ? 320 : 500 + car.aiSkill * 85 + Math.sin(raceTime / 900 + car.aiPhase) * 35) * boost;

    car.angle += turn * (2.25 + car.aiSkill * 0.55) * dt;
    car.speed += (desiredSpeed - car.speed) * (0.85 + car.aiSkill * 0.28) * dt;
    if (Math.abs(turn) > 0.55 && car.speed > 280 && Math.random() < 0.1) addSkid(car);
  }

  function addSkid(car) {
    const rearX = car.x - Math.cos(car.angle) * 33;
    const rearY = car.y - Math.sin(car.angle) * 33;
    skidMarks.push({ x: rearX, y: rearY, angle: car.angle, life: 2.8, alpha: 0.34 });
    if (skidMarks.length > 160) skidMarks.shift();
    emitParticle(rearX, rearY, 'rgba(190,162,116,0.46)', 1, 0.5);
  }

  function updateCar(car, dt) {
    if (car.finished) return;
    if (car.isPlayer) updatePlayer(car, dt); else updateAI(car, dt);
    handleTurbo(car, dt);

    if (car.spin !== 0) {
      car.angle += car.spin * dt;
      car.spin = lerp(car.spin, 0, dt * 2.6);
      if (Math.abs(car.spin) < 0.08) car.spin = 0;
    }

    const drift = car.isPlayer ? 0.105 : 0.075;
    const forwardX = Math.cos(car.angle) * car.speed;
    const forwardY = Math.sin(car.angle) * car.speed;
    car.vx = lerp(car.vx, forwardX, 1 - Math.pow(drift, dt));
    car.vy = lerp(car.vy, forwardY, 1 - Math.pow(drift, dt));
    car.x += car.vx * dt;
    car.y += car.vy * dt;
    car.x = clamp(car.x, 80, WORLD.width - 80);
    car.y = clamp(car.y, 80, WORLD.height - 80);
    car.invulnerable = Math.max(0, car.invulnerable - dt);

    const offTrack = !isOnTrack(car);
    if (offTrack && Math.abs(car.speed) > 130 && Math.random() < 0.25) emitParticle(car.x, car.y, 'rgba(130,104,56,0.5)', 1, 0.75);
    collideObstacles(car);
    updateProgress(car);
  }

  function update(dt) {
    if (state !== 'racing') return;
    raceTime += dt * 1000;
    for (const car of cars) updateCar(car, dt);
    updateCarCollisions();
    updateEffects(dt);
    updateCamera(dt);
    updateHUD();
    if (audio) audio.setEngine(Math.abs(player.speed), player.boost > 0, Math.abs(wrapAngle(player.angle - player.steerAngle)) > 0.08);
  }

  function updateCarCollisions() {
    for (let i = 0; i < cars.length; i += 1) {
      for (let j = i + 1; j < cars.length; j += 1) {
        const a = cars[i];
        const b = cars[j];
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const d = Math.hypot(dx, dy);
        if (d > 0 && d < 58) {
          const nx = dx / d;
          const ny = dy / d;
          const push = (58 - d) * 0.52;
          a.x += nx * push; a.y += ny * push; b.x -= nx * push; b.y -= ny * push;
          a.vx += nx * 70; a.vy += ny * 70; b.vx -= nx * 70; b.vy -= ny * 70;
          a.speed *= 0.96; b.speed *= 0.96;
        }
      }
    }
  }

  function updateEffects(dt) {
    particles = particles.filter(p => {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 1 - dt * 2.1;
      p.vy *= 1 - dt * 2.1;
      return p.life > 0;
    });
    skidMarks = skidMarks.filter(mark => {
      mark.life -= dt;
      return mark.life > 0;
    });
  }

  function updateCamera(dt) {
    const lookAhead = Math.min(170, Math.abs(player.speed) * 0.28);
    const targetX = player.x + Math.cos(player.angle) * lookAhead;
    const targetY = player.y + Math.sin(player.angle) * lookAhead;
    camera.x = lerp(camera.x, targetX, 1 - Math.pow(0.008, dt));
    camera.y = lerp(camera.y, targetY, 1 - Math.pow(0.008, dt));
  }

  function updateHUD() {
    const ranking = [...cars].sort((a, b) => b.progress - a.progress);
    const position = ranking.findIndex(car => car === player) + 1;
    positionText.textContent = `${position}º`;
    speedText.textContent = Math.round(Math.abs(player.speed) * 0.62).toString();
    lapText.textContent = `${Math.min(player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`;
    timerText.textContent = formatTime(raceTime);
    turboFill.style.width = `${clamp(player.boost / 1.25, 0, 1) * 100}%`;
  }

  function finishRace() {
    state = 'finished';
    const playerPosition = finishOrder.findIndex(car => car === player) + 1 || cars.length;
    const won = playerPosition === 1;
    resultKicker.textContent = won ? 'Campeão da pista' : 'Corrida encerrada';
    resultTitle.textContent = won ? 'Vitória!' : 'Derrota!';
    resultMessage.textContent = won
      ? `Você venceu em ${formatTime(player.finishTime)}. Turbo perfeito!`
      : `Você terminou em ${playerPosition}º. Ajuste as curvas e tente de novo!`;
    endScreen.classList.add('is-visible');
    if (audio) audio.setEngine(0, false, false);
  }

  function drawRoundedTrack(strokeStyle, width, shadow = false) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = width;
    if (shadow) { ctx.shadowColor = 'rgba(0,0,0,0.38)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 16; }
    ctx.beginPath();
    ctx.moveTo(waypoints[0].x, waypoints[0].y);
    for (let i = 1; i <= waypoints.length; i += 1) {
      const p0 = waypoints[(i - 1 + waypoints.length) % waypoints.length];
      const p1 = waypoints[i % waypoints.length];
      const mid = { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 };
      ctx.quadraticCurveTo(p0.x, p0.y, mid.x, mid.y);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  function drawWorld() {
    ctx.fillStyle = '#153c1b';
    ctx.fillRect(0, 0, WORLD.width, WORLD.height);
    drawGrassPattern();
    drawRoundedTrack('#6a4a2e', ROAD_WIDTH + 54, true);
    drawRoundedTrack('#2b2f36', ROAD_WIDTH);
    drawRoundedTrack('#39404a', ROAD_WIDTH - 42);
    drawTrackDetails();
    drawTurboZones();
    drawObstacles();
    drawSkidMarks();
    drawParticles();
    [...cars].sort((a, b) => a.y - b.y).forEach(drawCar);
  }

  function drawGrassPattern() {
    ctx.save();
    ctx.globalAlpha = 0.18;
    for (let x = -80; x < WORLD.width; x += 110) {
      for (let y = -80; y < WORLD.height; y += 90) {
        ctx.fillStyle = (x + y) % 220 === 0 ? '#235426' : '#0e2d13';
        ctx.beginPath();
        ctx.ellipse(x, y, 42, 15, (x + y) * 0.01, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawTrackDetails() {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash([36, 32]);
    drawRoundedTrack('rgba(255,255,255,0.28)', 8);
    ctx.setLineDash([]);

    ctx.strokeStyle = 'rgba(255,202,58,0.85)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(565, 1605);
    ctx.lineTo(820, 1685);
    ctx.stroke();

    for (let i = 0; i < 9; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? '#f8f8f8' : '#111';
      ctx.fillRect(594 + i * 28, 1609 + i * 9, 28, 28);
    }
    ctx.restore();
  }

  function drawTurboZones() {
    for (const zone of turboZones) {
      ctx.save();
      ctx.translate(zone.x, zone.y);
      ctx.rotate(zone.angle);
      const gradient = ctx.createLinearGradient(-150, 0, 150, 0);
      gradient.addColorStop(0, 'rgba(51,230,255,0.08)');
      gradient.addColorStop(0.5, 'rgba(255,255,255,0.56)');
      gradient.addColorStop(1, 'rgba(255,79,216,0.08)');
      ctx.fillStyle = gradient;
      ctx.shadowColor = '#33e6ff';
      ctx.shadowBlur = 22;
      for (let i = -1; i <= 1; i += 1) {
        ctx.beginPath();
        ctx.moveTo(-105, i * 46 - 25);
        ctx.lineTo(105, i * 46);
        ctx.lineTo(-105, i * 46 + 25);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawObstacles() {
    for (const obstacle of obstacles) {
      ctx.save();
      ctx.translate(obstacle.x, obstacle.y);
      if (obstacle.type === 'cone') {
        ctx.fillStyle = '#ff7a18';
        ctx.strokeStyle = '#fff3d1';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(0, -30); ctx.lineTo(24, 24); ctx.lineTo(-24, 24); ctx.closePath();
        ctx.fill(); ctx.stroke();
      } else if (obstacle.type === 'tire') {
        ctx.fillStyle = '#111318';
        ctx.strokeStyle = '#4d5560';
        ctx.lineWidth = 12;
        ctx.beginPath(); ctx.arc(0, 0, obstacle.r, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = '#20242b'; ctx.lineWidth = 10; ctx.beginPath(); ctx.arc(0, 0, obstacle.r * 0.45, 0, TAU); ctx.stroke();
      } else {
        ctx.rotate(-0.7);
        ctx.fillStyle = '#d93030';
        ctx.fillRect(-58, -20, 116, 40);
        ctx.fillStyle = '#f7fbff';
        for (let i = -2; i <= 2; i += 1) ctx.fillRect(i * 25 - 6, -20, 12, 40);
      }
      ctx.restore();
    }
  }

  function drawSkidMarks() {
    for (const mark of skidMarks) {
      ctx.save();
      ctx.translate(mark.x, mark.y);
      ctx.rotate(mark.angle);
      ctx.globalAlpha = mark.alpha * clamp(mark.life / 2.8, 0, 1);
      ctx.fillStyle = '#07090c';
      ctx.fillRect(-28, -4, 56, 8);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function drawParticles() {
    for (const p of particles) {
      ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * clamp(p.life / p.maxLife, 0.25, 1), 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawCar(car) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle + Math.PI / 2);
    const flicker = car.invulnerable > 0 && Math.floor(car.invulnerable * 18) % 2 === 0;
    if (!flicker) {
      if (car.boost > 0) {
        ctx.shadowColor = car.isPlayer ? '#33e6ff' : car.color;
        ctx.shadowBlur = 28;
        ctx.fillStyle = 'rgba(51,230,255,0.45)';
        ctx.beginPath();
        ctx.moveTo(-17, 48); ctx.lineTo(0, 96 + Math.random() * 22); ctx.lineTo(17, 48); ctx.closePath();
        ctx.fill();
      }
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 8;
      ctx.fillStyle = car.color;
      roundRect(ctx, -26, -43, 52, 86, 15);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      roundRect(ctx, -17, -24, 34, 28, 8);
      ctx.fill();
      ctx.fillStyle = '#10131a';
      ctx.fillRect(-30, -31, 8, 22); ctx.fillRect(22, -31, 8, 22); ctx.fillRect(-30, 20, 8, 24); ctx.fillRect(22, 20, 8, 24);
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.font = 'bold 18px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText(car.isPlayer ? '★' : car.id[0], 0, 30);
    }
    ctx.restore();
  }

  function roundRect(context, x, y, w, h, r) {
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + w, y, x + w, y + h, r);
    context.arcTo(x + w, y + h, x, y + h, r);
    context.arcTo(x, y + h, x, y, r);
    context.arcTo(x, y, x + w, y, r);
    context.closePath();
  }

  function render() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    const scale = Math.min(canvas.width / 1280, canvas.height / 720) * 1.02;
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.scale(scale, scale);
    ctx.translate(-camera.x, -camera.y);
    drawWorld();
    ctx.restore();

    if (state === 'start') drawAttractMode();
    if (player && player.boost > 0) drawSpeedLines();
  }

  function drawAttractMode() {
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#33e6ff';
    for (let i = 0; i < 20; i += 1) {
      const y = (performance.now() * 0.25 + i * 90) % canvas.height;
      ctx.fillRect((i * 173) % canvas.width, y, 4, 46);
    }
    ctx.restore();
  }

  function drawSpeedLines() {
    ctx.save();
    ctx.globalAlpha = clamp(player.boost, 0, 1) * 0.4;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    for (let i = 0; i < 22; i += 1) {
      const x = Math.random() * canvas.width;
      const y = Math.random() * canvas.height;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - Math.cos(player.angle) * 80, y - Math.sin(player.angle) * 80);
      ctx.stroke();
    }
    ctx.restore();
  }

  function loop(time) {
    const dt = Math.min(0.033, (time - lastTime) / 1000 || 0);
    lastTime = time;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }

  window.addEventListener('resize', resize);
  window.addEventListener('keydown', event => {
    if (event.code === 'Space') { keys.accelerate = true; event.preventDefault(); }
    if (event.code === 'ArrowLeft') { keys.left = true; event.preventDefault(); }
    if (event.code === 'ArrowRight') { keys.right = true; event.preventDefault(); }
  });
  window.addEventListener('keyup', event => {
    if (event.code === 'Space') { keys.accelerate = false; event.preventDefault(); }
    if (event.code === 'ArrowLeft') { keys.left = false; event.preventDefault(); }
    if (event.code === 'ArrowRight') { keys.right = false; event.preventDefault(); }
  });

  playButton.addEventListener('click', async () => {
    const sound = initAudio();
    if (sound && sound.context.state === 'suspended') await sound.context.resume();
    resetRace();
  });

  restartButton.addEventListener('click', async () => {
    const sound = initAudio();
    if (sound && sound.context.state === 'suspended') await sound.context.resume();
    resetRace();
  });

  resize();
  cars = startGrid.map((_, index) => createCar(index, index === 0));
  player = cars[0];
  camera = { x: player.x, y: player.y };
  requestAnimationFrame(loop);
})();
