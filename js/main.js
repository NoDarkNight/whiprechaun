'use strict';
// Main loop: a fixed 60 Hz update with rendering once per frame.

function tickEffects(dt) {
  for (const q of G.parts) { q.life -= dt; q.vy += q.g * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.95; q.vy *= 0.95; }
  G.parts = G.parts.filter((q) => q.life > 0);
  for (const k of ['floats', 'rings']) {
    for (const f of G[k]) f.t += dt;
    G[k] = G[k].filter((f) => f.t < f.life);
  }
  for (const k of ['banner', 'toast']) if (G[k] && (G[k].t += dt) >= G[k].life) G[k] = null;
  for (const it of G.items) it.t += dt;
  G.shake *= 0.86;
  G.flash = Math.max(0, G.flash - dt);
}

function updateCamera() {
  const p = G.player;
  let tx = p.x, ty = p.y - 8;
  if (Input.aimMode === 'mouse' && G.state === 'play') { tx += (Input.mouse.x - V.W / 2) * 0.14; ty += (Input.mouse.y - V.H / 2) * 0.14; }
  G.cam.x = lerp(G.cam.x, tx, 0.12);
  G.cam.y = lerp(G.cam.y, ty, 0.12);
  G.view.x = Math.round(G.cam.x - V.W / 2);
  G.view.y = Math.round(G.cam.y - V.H / 2);
}

function updatePlay(dt) {
  const p = G.player;
  G.runTime += dt;
  p.update(dt);
  G.flowT -= dt;
  if (G.flowT <= 0) { G.flowT = 0.2; updateFlow(); }
  updateEnemies(dt);
  updateShots(dt);
  updateBlasts(dt);
  updatePicks(dt);
  updateSpikes();
  updateRooms(dt);
  G.map.props = G.map.props.filter((c) => !c.dead);

  G.near = null;
  let best = 24;
  for (const it of G.items) {
    if (it.kind === 'keeper' || (it.trial && it.trial.locked)) continue;
    refreshItem(it);
    const d = hyp(it.x - p.x, it.y - p.y);
    if (d < best) { best = d; G.near = it; }
  }
  if (G.near && Input.hit('KeyE', 'KeyF') && !G.fadeTo) { useItem(G.near); G.near = null; }
}

function step(dt) {
  G.time += dt;
  if (Input.hit('KeyM')) Sfx.toggleMute();
  if (G.fadeTo) {
    G.fade += dt * 2.4;
    if (G.fade >= 1) { const fn = G.fadeTo; G.fadeTo = null; G.fade = 1; fn(); }
  } else if (G.fade > 0) G.fade = Math.max(0, G.fade - dt * 2.4);

  const go = Input.hit('Enter', 'Mouse0', 'Space');
  if (G.paused || G.record) {
    const d = (Input.hit('ArrowDown', 'KeyS') ? 1 : 0) - (Input.hit('ArrowUp', 'KeyW') ? 1 : 0);
    if (d) { G.pick += d; Input.aimMode = 'keys'; }
  }
  if (G.state === 'title') {
    if (G.record) { if (go || Input.hit('Escape', 'KeyC')) G.record = false; return; }
    if (Input.hit('KeyC')) { G.record = true; G.pick = 0; return; }
    Demo.step(dt);
    Music.play('title');
    if (go) fadeTo(() => newRun());
  } else if (G.state === 'win') {
    G.deadT += dt;
    if (go && G.deadT > 1.2) fadeTo(() => newRun());
  } else if (G.state === 'dead') {
    G.deadT += dt;
    if (G.slow > 0) { G.slow -= dt; dt *= 0.3; }
    tickEffects(dt);
    updateEnemies(dt); updateShots(dt); updateCamera();
    if ((go || Input.hit('KeyR')) && G.deadT > 1.2) fadeTo(() => newRun());
  } else {
    if (Input.hit('Escape', 'KeyP')) { G.paused = !G.paused; G.pick = 0; }
    if (G.paused) { if (Input.hit('KeyR')) fadeTo(() => newRun()); return; }
    if (G.slow > 0) { G.slow -= dt; dt *= 0.35; }
    updatePlay(dt);
    tickEffects(dt);
    updateCamera();
  }
}

function onBlur() { if (G.state === 'play') G.paused = true; }

let last = 0, acc = 0;
function frame(now) {
  acc = Math.min(acc + (now - last) / 1000, 0.1);
  last = now;
  while (acc >= DT) {
    acc -= DT;
    // Hit-stop freezes the world but keeps presses waiting, so inputs are not lost.
    if (G.stop > 0) { G.stop -= DT; continue; }
    step(DT);
    Input.pressed.clear();
  }
  Music.tick();
  render();
  requestAnimationFrame(frame);
}

addEventListener('resize', resize);
resize();
Input.init(screenEl, toView);
Demo.step(DT);
requestAnimationFrame((t) => { last = t; frame(t); });
