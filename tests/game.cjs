// Replace the animation scheduler only in a disposable copy. Run the actual
// input, fixed-step, WebGL and persistence code with a controlled frame clock.
const { chromium } = require('playwright-core');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');

function harness() {
  const check = (ok, msg) => { if (!ok) throw Error(msg); };
  function tick(seconds = 1 / 60) {
    _clock.getDelta = () => seconds;
    frame();
  }
  function key(code, key = code) {
    window.dispatchEvent(new KeyboardEvent('keydown', { code, key }));
    tick();
    window.dispatchEvent(new KeyboardEvent('keyup', { code, key }));
  }
  const steps = n => { for (let i = 0; i < n && state === 'playing'; i++) update(STEP); };
  window.checkLightThemes = () => {
    check(document.documentElement.dataset.mode === 'light' && !composer, 'light renderer');
    const luminance = value => {
      const { r, g, b } = new THREE.Color(value);
      return .2126*r + .7152*g + .0722*b;
    };
    // A monochrome theme, a theme with red on both sides, and pale UI text.
    for (const theme of [
      { accent:'#777777', blue:'#222222', red:'#333333', green:'#444444' },
      { accent:'#a72354', red:'#a92d49', blue:'#a72354', magenta:'#8f1248' },
      { foreground:'#fefefe', accent:'#ffeeee', blue:'#205ea6' }
    ]) {
      const p = { ...PALETTE, ...theme };
      lightPalette(p, theme);
      const contrast = key => (luminance(p.background) + .05) / (luminance(p[key]) + .05);
      check(contrast('foreground') >= 4.5 && contrast('accent') >= 4.5, 'light text contrast');
      const hues = [];
      for (const key of ['player','red','green','magenta','cyan']) {
        check(contrast(key) >= 3, key + ' contrast');
        const { h, s } = new THREE.Color(p[key]).getHSL({}, THREE.SRGBColorSpace);
        check(s > .3 && hues.every(other => Math.abs(h-other) > .05), key + ' colour separation');
        hues.push(h);
      }
      if (theme.blue === '#205ea6') check(p.player === theme.blue, 'alternate theme swatch');
    }
    for (const id of ['help','paused','over']) {
      show(id);
      const panel = $(id).firstElementChild;
      check(panel.scrollWidth <= panel.clientWidth && panel.scrollHeight <= panel.clientHeight, id + ' fit');
    }
    show('title');
  };
  window.checkLayout = () => {
    window.dispatchEvent(new Event('resize'));
    tick();
    const copy = document.querySelector('#title > div');
    check(copy.scrollWidth <= copy.clientWidth && copy.scrollHeight <= copy.clientHeight,
      `title overflow at ${innerWidth}×${innerHeight}`);
    const canvas = renderer.domElement;
    check(canvas.clientWidth === innerWidth && canvas.clientHeight === innerHeight, 'canvas fit');
    check(canvas.width * canvas.height <= 3200000, 'pixel budget');
    if (composer) {
      check(Math.abs(composer.readBuffer.width - canvas.width) < 1, 'composer size');
      check(composer.passes[1].renderTargetBright.width * composer.passes[1].renderTargetBright.height < 170000,
        'bloom pixel budget');
    }
    const bestText = $('best').textContent;
    $('score').textContent = '789,123';
    $('best').textContent = '1,234,567';
    const mid = $('mid').getBoundingClientRect();
    check(Math.abs(mid.left + mid.width / 2 - innerWidth / 2) < 1, 'HUD center');
    const right = $('best').parentElement.getBoundingClientRect();
    check(right.right <= innerWidth && (right.left >= mid.right || right.bottom <= mid.top), 'HUD overlap ' + innerWidth);
    check($('score').getBoundingClientRect().right < right.left, 'score and best overlap');
    $('score').textContent = '0';
    $('best').textContent = bestText;
    const point = new THREE.Vector3();
    for (const f of [1, .5, 0]) {
      frameCamera(f);
      for (let i = 0; i < 360; i++) {
        polar(9.3, i * Math.PI / 180, 0, point).project(camera);
        const x = (1 + point.x) * innerWidth / 2, y = (1 - point.y) * innerHeight / 2;
        check(Math.abs(point.x) < 1 && Math.abs(point.y) < 1, 'cropped orbit');
        if (!f) check(y > $('hud').offsetTop + $('hud').offsetHeight, 'HUD overlaps dial');
        if (f === 1) check(innerWidth > 1.2 * innerHeight
          ? x > copy.offsetLeft + copy.offsetWidth : y < copy.offsetTop, 'title overlaps dial');
      }
    }
  };
  // Render real Web Audio samples without relying on an output device or wall time.
  window.checkAudio = async () => {
    const rate = 48000;
    const render = async (setup, interrupt) => {
      _audio = new OfflineAudioContext(1, rate / 2, rate);
      setup();
      const paused = interrupt && _audio.suspend(.05);
      const result = _audio.startRendering();
      if (paused) {
        await paused;
        interrupt();
        await _audio.resume();
      }
      const samples = (await result).getChannelData(0);
      return (from, to) => samples.slice(from * rate, to * rate)
        .reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0);
    };
    const launch = await render(startRound);
    check(launch(0, .04) > .05 && launch(.13, .5) === 0, 'start cue while unlocking');
    const levelUp = () => {
      elapsed = 15;
      level = 1;
      update(STEP);
    };
    const chime = await render(levelUp);
    check(chime(0, .04) > .01 && chime(.13, .16) > .01, 'two-note level cue');
    const paused = await render(levelUp, () => show('paused'));
    check(paused(0, .04) > .01 && paused(.065, .5) === 0, 'pause cancels scheduled note');
    const muted = await render(() => {
      show('playing');
      noise(.4, .3, 900);
    }, () => {
      _pressed.add('m');
      tick();
      sound(440, .2, 'sine', 660, .2);
    });
    check(muted(0, .04) > .001 && muted(.065, .5) === 0, 'mute stops noise and blocks new tones');
    _pressed.add('m');
    tick();
    const restart = await render(() => die('test'), startRound);
    check(restart(0, .04) > .01 && restart(.19, .5) === 0, 'restart cuts death effects');
    _audio = new OfflineAudioContext(1, rate * 2, rate);
    elapsed = 76;
    level = 6;
    beamTimer = 0;
    phaseT = 2;
    update(STEP);
    check(beams.filter(b => b.active).length === 2 && voices.size === 1, 'one warning for paired beams');
    show('paused');
    check(voices.size === 0, 'pause stops warning');
    show('playing');
    check(voices.size === 1, 'resume restores warning');
    for (const beam of beams) if (beam.active) beam.age = BEAM_WARN;
    update(STEP);
    check([...voices.keys()].filter(source => source instanceof AudioBufferSourceNode).length === 1,
      'one impact for paired beams');
  };
  window.runChecks = stage => {
    check(state === 'title', 'expected title');
    if (stage === 'delayed') for (let i = 0; i < 3; i++) tick(0.1);
    key('Space', ' ');
    check(state === 'playing', 'start');
    if (stage === 'reload') {
      check(best >= 1234, 'saved best');
      return;
    }
    // The physical A key produces P on this simulated layout.
    key('KeyA', 'P');
    check(state === 'paused', 'layout-aware pause');
    const frozen = score;
    shake = 0.5;
    const pausedFrame = renderer.info.render.frame;
    tick(1);
    check(renderer.info.render.frame === pausedFrame, 'paused scene redrawn');
    check(reducedMotion.matches ? shake === 0 : shake > 0, 'motion preference');
    check(score === frozen, 'pause');
    key('Escape');
    check(state === 'playing', 'resume');
    const before = elapsed;
    tick(1);
    check(elapsed > before && elapsed - before <= 0.10001, 'slow frame clamp');
    key('ArrowUp');
    check(ring === 2, 'hop');
    key('Space', ' ');
    check(charges === 0 && phaseT > 0, 'phase');
    if (stage === 'natural') {
      let frames = 0;
      while (frames < 120 * 180 && state === 'playing') { update(STEP); frames++; }
      check(state === 'over', 'natural collision');
      return [frames, angle, score, document.querySelector('#over-detail').textContent];
    }
    if (FIXED_SEED) {
      const trace = [];
      for (let second = 1; second <= 65; second++) {
        phaseT = 2;
        steps(120);
        check(level === Math.floor(second / 15) + 1, 'difficulty curve');
        if (second === 32) check(beams.some(b => b.active && !b.fired), 'level 3 flare warning');
        if (second === 47) check(mines.some(m => m.active && !m.armed), 'level 4 mine warning');
        trace.push([angle, score, level, comets.filter(c => c.active).map(c => [c.ring, c.angle])]);
      }
      return trace;
    }
    startRound();
    for (let i = 1; i <= 4; i++) {
      spawnMote();
      motes[0].mesh.position.copy(player.position);
      tick();
      check(combo === i && document.querySelectorAll('#recharge .on').length === i % 4, 'mote chain');
    }
    check(charges === 2 && peakCombo === 4, 'phase recharge');
    const approach = () => {
      spawnComet(ring, angle + .23, 1);
      comets[0].age = .5;
      tick();
      check(comets[0].near && !grazes, 'no premature graze');
    };
    approach();
    steps(20);
    check(state === 'over' && !grazes && $('over-stats').textContent.includes('peak x4'), 'fatal pass');
    startRound();
    approach();
    key('Space', ' ');
    steps(45);
    check(!grazes && state === 'playing', 'phased pass');
    startRound();
    combo = 3; comboT = 1;
    approach();
    comets[0].angle = angle - .35;
    tick();
    check(grazes === 1 && comboT > 3.9 && Math.floor(score) === 75, 'clean graze');
    check($('graze').textContent === 'Graze +75', 'bonus feedback');
    comets[0].life = .6;
    moteTimer = cometTimer = 10;
    steps(490);
    tick();
    check(grazes === 1 && combo === 1 && !$('multiplier').textContent, 'combo expiry');
    startRound();
    check(!grazes && peakCombo === 1, 'reset run stats');
    for (let i = 0; i < 12; i++) {
      spawnComet(i % 4, i * .5, .65);
      comets[i].age = 1;
    }
    burst(player.position, PALETTE.green, 24);
    draw(0);
    renderer.render(scene, camera);
    const { calls, triangles } = renderer.info.render;
    check(calls <= 32 && triangles < 9000, `scene budget: ${calls} calls, ${triangles} triangles`);
    check(cometBodies.count === 12 && sparkLimit === 24, 'active batch sizes');
    burst(player.position, PALETTE.green, PARTICLES, 1, .1);
    draw(.01);
    check(pGeom.drawRange.count === PARTICLES, 'wrapped spark pool');
    draw(.2);
    check(!sparkLimit && !pGeom.drawRange.count, 'expired spark pool');
    startRound();
    draw(0);
    check(!cometBodies.visible && !tails.visible, 'empty comet batch');
    score = 1234;
    die('collision');
    check(state === 'over' && document.querySelector('#over.show'), 'game over');
    key('Space', ' ');
    check(state === 'playing' && score === 0, 'restart');
    check(!shake && !moon.visible && !sparksAlive && !pGeom.drawRange.count, 'restart effects');
    const tap = code => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code, key: code }));
    };
    tap('ArrowUp');
    tap('ArrowUp');
    tap('ArrowRight');
    tap('Space');
    tick(1 / 240);
    check(ring === 3 && charges === 0 && phaseT > 0 && elapsed === 0, 'first paint input');
    tick(1 / 240);
    check(throttle > 1 && ring === 3, 'brief boost');
    tap('ArrowDown');
    tap('ArrowUp');
    tick();
    check(ring === 3, 'hop event order');
    tap('ArrowDown');
    window.dispatchEvent(new Event('blur'));
    const lostFocusAt = elapsed;
    tick(1);
    check(state === 'paused' && elapsed === lostFocusAt, 'focus loss');
    key('Escape');
    tick();
    check(ring === 3, 'stale hop after blur');
    key('Slash', '?');
    check(state === 'help', 'in-game help');
    key('Escape');
    check(state === 'paused', 'safe help exit');
    key('KeyM', 'm');
    check($('sound-status').textContent === 'Sound off', 'mute feedback');
    key('KeyM', 'm');
    check($('sound-status').textContent === 'Sound on', 'unmute feedback');
    const canvas = renderer.domElement;
    check(canvas.clientWidth === innerWidth && canvas.clientHeight === innerHeight, 'canvas fit');
    check(!renderer.getContext().isContextLost(), 'WebGL context');
    return { width: innerWidth, height: innerHeight, geometries: renderer.info.memory.geometries };
  };
}

(async () => {
  const tmp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'vibes-'));
  let browser;
  try {
    const dir = path.join(tmp, 'game');
    fs.mkdirSync(dir);
    fs.copyFileSync(process.env.THREE_JS || path.join(root, '../three.min.js'), path.join(tmp, 'three.min.js'));
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const file = path.join(dir, 'index.html');
    fs.writeFileSync(file, html.replace('renderer.setAnimationLoop(frame);', () => '(' + harness + ')();'));
    browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium',
      args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
    const errors = [];
    for (const [width, height, light] of [[1260, 540, false], [420, 720, true]]) {
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: light ? 2 : 1 });
      await page.emulateMedia({ reducedMotion: light ? 'reduce' : 'no-preference' });
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
      const palette = light ? { mode: 'light', background: '#eff1f5', foreground: '#4c4f69', accent: '#1e66f5' } : {};
      const url = pathToFileURL(file).href + '#palette=' + encodeURIComponent(JSON.stringify(palette));
      const run = stage => page.evaluate(stage => window.runChecks(stage), stage);
      await page.goto(url);
      if (!light) {
        await page.evaluate(() => window.checkAudio());
        await page.reload();
      }
      if (light) {
        for (const [width, height] of [[320,568], [960,360], [1024,768], [420,720]]) {
          await page.setViewportSize({ width, height });
          await page.evaluate(() => { window.checkLayout(); window.checkLightThemes(); });
        }
      } else {
        for (const [width, height] of [[320,568], [360,800], [481,900], [640,960], [768,1024], [720,720], [960,800],
          [1024,768], [1440,900], [960,360], [1920,540], [3440,1440], [1260,540]]) {
          await page.setViewportSize({ width, height });
          await page.evaluate(() => window.checkLayout());
        }
      }
      console.log(await run('round'));
      await page.reload();
      await run('reload');
      await page.goto(url + '&seed=7');
      await page.reload();
      const trace = await run('seed');
      await page.reload();
      assert.deepEqual(await run('delayed'), trace);
      await page.reload();
      const ending = await run('natural');
      await page.reload();
      assert.deepEqual(await run('natural'), ending);
      await page.close();
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
