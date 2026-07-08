(() => {
  const startScreen = document.getElementById('start-screen');
  const controllerScreen = document.getElementById('controller-screen');
  const nameForm = document.getElementById('name-form');
  const nameInput = document.getElementById('name-input');
  const operatorName = document.getElementById('operator-name');
  const exitBtn = document.getElementById('exit-btn');
  const statusBar = document.getElementById('status-bar');
  const homeIndicator = document.getElementById('home-indicator');

  function setChrome(dark) {
    statusBar.classList.toggle('on-dark', dark);
    homeIndicator.classList.toggle('on-dark', dark);
  }

  // ---------------- Remember operator name ----------------
  const NAME_KEY = 'craneOperatorName';
  const savedName = localStorage.getItem(NAME_KEY);
  if (savedName) nameInput.value = savedName;

  // ---------------- Phone status bar clock ----------------
  const statusTime = document.getElementById('status-time');
  function updateClock() {
    const d = new Date();
    let h = d.getHours();
    const m = String(d.getMinutes()).padStart(2, '0');
    h = h % 12; if (h === 0) h = 12;
    statusTime.textContent = `${h}:${m}`;
  }
  updateClock();
  setInterval(updateClock, 15000);

  // ---------------- Toast ----------------
  const toastEl = document.getElementById('toast');
  let toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1400);
  }

  // ---------------- Sound + haptics ----------------
  let audioCtx = null;
  function ensureAudio() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }
  function beep({ freq = 440, to = null, duration = 100, type = 'sine', volume = 0.15 } = {}) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (to) osc.frequency.linearRampToValueAtTime(to, now + duration / 1000);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration / 1000);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration / 1000 + 0.03);
  }
  function vibrate(pattern) {
    if (navigator.vibrate) navigator.vibrate(pattern);
  }

  nameForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = nameInput.value.trim();
    if (!name) return;
    localStorage.setItem(NAME_KEY, name);
    operatorName.textContent = name;
    startScreen.classList.remove('active');
    controllerScreen.classList.add('active');
    setChrome(false);
    setPowered(false, { silent: true });
  });

  exitBtn.addEventListener('click', () => {
    setPowered(false, { silent: true });
    controllerScreen.classList.remove('active');
    startScreen.classList.add('active');
    setChrome(true);
    nameInput.focus();
  });

  // ---------------- Joystick factory ----------------
  const MAX_TILT = 22; // deg, how far the ball leans when pushed to the edge

  function makeJoystick(baseId, stickId, shadowId) {
    const base = document.getElementById(baseId);
    const stick = document.getElementById(stickId);
    const shadow = document.getElementById(shadowId);
    const state = { x: 0, y: 0 };
    let dragging = false;
    let activeId = null;
    let radius = 55; // recomputed from the actual (responsive) element size on each drag

    function setStick(dx, dy) {
      const dist = Math.hypot(dx, dy);
      const clamped = dist > radius ? radius / dist : 1;
      const cx = dx * clamped;
      const cy = dy * clamped;
      state.x = cx / radius;
      state.y = cy / radius;

      const tiltX = -state.y * MAX_TILT;
      const tiltY = state.x * MAX_TILT;
      stick.style.transform =
        `translate(calc(-50% + ${cx}px), calc(-50% + ${cy}px)) rotateX(${tiltX}deg) rotateY(${tiltY}deg)`;

      const shadowShift = 0.35;
      shadow.style.transform =
        `translate(calc(-50% + ${cx * shadowShift}px), calc(-50% + ${cy * shadowShift}px))`;
      shadow.style.opacity = String(1 - (dist / radius) * 0.5);
    }

    function resetStick() {
      stick.classList.remove('dragging');
      stick.style.transform = 'translate(-50%, -50%)';
      shadow.style.transform = 'translate(-50%, -50%)';
      shadow.style.opacity = '1';
      state.x = 0; state.y = 0;
    }

    function pointerPos(e) {
      const rect = base.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      return { dx: e.clientX - cx, dy: e.clientY - cy };
    }

    base.addEventListener('pointerdown', (e) => {
      dragging = true;
      activeId = e.pointerId;
      base.setPointerCapture(activeId);
      stick.classList.add('dragging');
      const baseRect = base.getBoundingClientRect();
      const stickRect = stick.getBoundingClientRect();
      radius = baseRect.width / 2 - stickRect.width / 2 - 6;
      const { dx, dy } = pointerPos(e);
      setStick(dx, dy);
    });
    base.addEventListener('pointermove', (e) => {
      if (!dragging || e.pointerId !== activeId) return;
      const { dx, dy } = pointerPos(e);
      setStick(dx, dy);
    });
    function endDrag(e) {
      if (e.pointerId !== activeId) return;
      dragging = false;
      activeId = null;
      resetStick();
    }
    base.addEventListener('pointerup', endDrag);
    base.addEventListener('pointercancel', endDrag);

    return state;
  }

  const joy1 = makeJoystick('joystick-base', 'joystick-stick', 'joystick-shadow');
  const joy2 = makeJoystick('joystick2-base', 'joystick2-stick', 'joystick2-shadow');

  // ---------------- Rope / hook / trolley state ----------------
  const ropeLine = document.getElementById('rope-line');
  const hookGroup = document.getElementById('hook-group');
  const hookLeft = document.getElementById('hook-left');
  const hookRight = document.getElementById('hook-right');
  const ropeIndicator = document.getElementById('rope-indicator');
  const angleReadout = document.getElementById('angle-readout');
  const reachReadout = document.getElementById('reach-readout');
  const loadStatus = document.getElementById('load-status');
  const grabBtn = document.getElementById('grab-btn');
  const releaseBtn = document.getElementById('release-btn');

  const ROPE_MIN = 20, ROPE_MAX = 150;
  const ANGLE_MIN = -75, ANGLE_MAX = 75;
  const TROLLEY_RANGE = 110; // px either side of center the pulley can slide
  const SLEW_RATE = 130;    // deg/sec at full deflection
  const HOIST_RATE = 170;   // px/sec at full deflection
  const TROLLEY_RATE = 130; // px/sec at full deflection
  const REACH_RATE = 60;    // %/sec at full deflection

  const ROPE_DEFAULT = 60, ANGLE_DEFAULT = 0, TROLLEY_DEFAULT = 0, REACH_DEFAULT = 50;
  let angle = ANGLE_DEFAULT;
  let ropeLength = ROPE_DEFAULT;
  let trolleyPos = TROLLEY_DEFAULT;
  let reach = REACH_DEFAULT;

  function setHook(open) {
    if (open) {
      hookLeft.setAttribute('d', 'M -8 10 L -13 0');
      hookRight.setAttribute('d', 'M 8 10 L 13 0');
      loadStatus.textContent = 'Open';
      loadStatus.style.color = '#22c55e';
    } else {
      hookLeft.setAttribute('d', 'M -8 10 L -3 2');
      hookRight.setAttribute('d', 'M 8 10 L 3 2');
      loadStatus.textContent = 'Closed';
      loadStatus.style.color = '#f43f5e';
    }
  }

  function applyVisuals() {
    angleReadout.textContent = `${Math.round(angle)}°`;
    ropeLine.setAttribute('y2', ropeLength.toFixed(1));
    hookGroup.setAttribute('transform', `translate(20 ${ropeLength.toFixed(1)})`);
    ropeIndicator.style.transform = `translate(calc(-50% + ${trolleyPos.toFixed(1)}px), 0)`;
    reachReadout.textContent = `${Math.round(reach)}%`;
  }

  grabBtn.addEventListener('click', () => {
    if (!powered) return;
    setHook(false);
    vibrate(20);
    beep({ freq: 780, duration: 90 });
    showToast('Hook Closed');
  });
  releaseBtn.addEventListener('click', () => {
    if (!powered) return;
    setHook(true);
    vibrate(20);
    beep({ freq: 480, duration: 90 });
    showToast('Hook Open');
  });

  // ---------------- Power / e-stop / session timer ----------------
  const powerToggle = document.getElementById('power-toggle');
  const estopBtn = document.getElementById('estop-btn');
  const timerReadout = document.getElementById('timer-readout');

  let powered = false;
  let sessionStart = null;
  let timerInterval = null;

  function updateTimer() {
    const elapsed = Math.floor((Date.now() - sessionStart) / 1000);
    const m = String(Math.floor(elapsed / 60)).padStart(2, '0');
    const s = String(elapsed % 60).padStart(2, '0');
    timerReadout.textContent = `${m}:${s}`;
  }

  function setPowered(on, opts = {}) {
    powered = on;
    controllerScreen.classList.toggle('powered', on);
    powerToggle.classList.toggle('on', on);
    powerToggle.setAttribute('aria-pressed', String(on));

    clearInterval(timerInterval);
    if (on) {
      sessionStart = Date.now();
      timerReadout.textContent = '00:00';
      timerInterval = setInterval(updateTimer, 1000);
    }

    if (!opts.silent) {
      vibrate(15);
      if (on) {
        beep({ freq: 300, to: 640, duration: 160 });
        showToast('Crane Powered ON');
      } else {
        beep({ freq: 640, to: 260, duration: 160 });
        showToast('Crane Powered OFF');
      }
    }
  }

  powerToggle.addEventListener('click', () => setPowered(!powered));

  estopBtn.addEventListener('click', () => {
    setPowered(false, { silent: true });
    angle = ANGLE_DEFAULT;
    ropeLength = ROPE_DEFAULT;
    trolleyPos = TROLLEY_DEFAULT;
    reach = REACH_DEFAULT;
    setHook(true);
    applyVisuals();
    vibrate([40, 60, 40, 60, 90]);
    beep({ freq: 160, duration: 320, type: 'square', volume: 0.2 });
    showToast('EMERGENCY STOP');
  });

  // ---------------- Animation loop ----------------
  let lastTime = null;
  function frame(t) {
    if (lastTime === null) lastTime = t;
    const dt = Math.min((t - lastTime) / 1000, 0.05);
    lastTime = t;

    if (powered) {
      const dz = 0.05;
      const j1x = Math.abs(joy1.x) > dz ? joy1.x : 0;
      const j1y = Math.abs(joy1.y) > dz ? joy1.y : 0;
      const j2x = Math.abs(joy2.x) > dz ? joy2.x : 0;
      const j2y = Math.abs(joy2.y) > dz ? joy2.y : 0;

      angle += j1x * SLEW_RATE * dt;
      angle = Math.max(ANGLE_MIN, Math.min(ANGLE_MAX, angle));

      ropeLength += j1y * HOIST_RATE * dt;
      ropeLength = Math.max(ROPE_MIN, Math.min(ROPE_MAX, ropeLength));

      trolleyPos += j2x * TROLLEY_RATE * dt;
      trolleyPos = Math.max(-TROLLEY_RANGE, Math.min(TROLLEY_RANGE, trolleyPos));

      reach += j2y * REACH_RATE * dt;
      reach = Math.max(0, Math.min(100, reach));
    }

    applyVisuals();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
