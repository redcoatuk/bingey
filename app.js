{
const $ = id => document.getElementById(id);
const app = $('app'), body = document.body;

// ---------- Settings, kept only on this device ----------
const DEFAULTS = {
  name: 'Bingey', voice: 'cori', pitch: 1.25, pace: 0.75, sync: 0, background: 'meadow', words: 'Bingey = Bingy',
  elKey: '', elVoice: 'h5EerLZbdVHFXe9rEGjM', elOther: '',
  phrases: ['Hello! It\'s me, {name}!', 'Shoes on, let\'s go!', 'Well done! That was brilliant!', 'Time to wash our hands.', 'Would you like a drink?', 'Dinner time! Come and sit with me.', 'Let\'s brush our teeth.', 'It\'s bath time. Splish, splash!', 'Can I have a wave?', 'Night night. Sleep well.'],
};
let S = { ...DEFAULTS };
try { S = { ...DEFAULTS, ...JSON.parse(localStorage.getItem('rabbit-settings') || '{}') }; } catch {}
const save = () => { try { localStorage.setItem('rabbit-settings', JSON.stringify(S)); } catch {} };
const withName = t => t.replaceAll('{name}', S.name);

// ---------- Mouth shapes ----------
// o: how open, w: wide (1) to round (-1), t: tongue up, f: teeth on lip
const SHAPE = {};
const shape = (chars, o, w = 0, t = 0, f = 0) => { for (const c of chars) SHAPE[c] = { o, w, t, f }; };
shape('mbp', 0); shape('fv', .1, .1, 0, 1); shape('θð', .24, .1, 1); shape('lɫ', .34, .1, .8);
shape('tdn', .2, .25, .5); shape('sz', .12, .5); shape('ʃʒʧʤ', .22, -.6); shape('ɹr', .26, -.5); shape('w', .16, -1);
shape('kɡgŋhx', .32); shape('j', .2, .6); shape('iɪ', .32, .85); shape('eɛ', .52, .5); shape('aæ', .85, .35);
shape('ɑɐʌ', .82); shape('ɒ', .74, -.35); shape('ɔo', .6, -.7); shape('uʊ', .3, -.95); shape('əɜɚ', .42);
const REST = { o: 0, w: 0, t: 0, f: 0 };
const LETTER = { a: 'a', b: 'b', c: 'k', d: 'd', e: 'e', f: 'f', g: 'k', h: 'h', i: 'i', j: 'ʤ', k: 'k', l: 'l', m: 'm', n: 'n', o: 'ɔ', p: 'p', q: 'k', r: 'ɹ', s: 's', t: 't', u: 'ʌ', v: 'v', w: 'w', x: 's', y: 'i', z: 'z' };

// Turn a list of [sound, seconds] into mouth keyframes. Length and stress marks borrow a neighbour's shape.
function mouthTrack(sounds, audio, rate) {
  const keys = []; let at = 0, last = REST;
  sounds.forEach(([c, d], i) => {
    let s = SHAPE[c];
    if (!s) {
      if (c === 'ː') s = last;
      else if (c === ' ' || c === 'ˈ' || c === 'ˌ') {
        const n = sounds.slice(i + 1, i + 4).map(x => SHAPE[x[0]]).find(Boolean) || REST;
        s = { o: (last.o + n.o) / 2 * .8, w: (last.w + n.w) / 2, t: 0, f: 0 };
      } else s = REST;
    }
    keys.push({ at, end: at + d, s }); at += d; last = s;
  });
  const step = Math.round(rate / 40), loud = [];
  for (let i = 0; i < audio.length; i += step) {
    let e = 0; const n = Math.min(audio.length, i + step);
    for (let j = i; j < n; j += 4) e += audio[j] * audio[j];
    loud.push(Math.sqrt(e / (step / 4)));
  }
  const top = [...loud].sort((a, b) => b - a)[Math.floor(loud.length * .1)] || 1;
  return { keys, loud: loud.map(v => Math.min(1, v / top)), step: step / rate };
}
function mouthAt(track, t) {
  if (t < 0) return REST;
  const k = track.keys.find(k => t < k.end); if (!k) return REST;
  const l = track.loud[Math.floor(t / track.step)] || 0;
  return { ...k.s, o: k.s.o * (l < .05 ? .15 : .6 + .5 * l) };
}

// ---------- Drawing the rabbit ----------
const el = Object.fromEntries(['head', 'earL', 'earR', 'armR', 'pupils', 'open', 'shut', 'brows', 'bodyG', 'mouthFill', 'mouthClipPath', 'mouthLine', 'tongue', 'teeth', 'gap'].map(i => [i, $(i)]));
const m = { o: 0, w: 0, t: 0, f: 0 };
let awake = false, blinkAt = 2, wave = 0, waveUntil = 0, bounce = 0, look = [0, 0], lookAt = 3, eyesShut = null;
const mix = (a, b, k) => a + (b - a) * k;
function drawMouth() {
  const W = 74 + (m.w > 0 ? 26 * m.w : 38 * m.w) - m.o * 6, H = m.o * 92, r = m.w < 0 ? 1 - m.w * .35 : 1;
  const top = `M${-W} -6Q0 ${26 - m.o * 24} ${W} -6`, bot = `C${W * .86 * r} ${15.5 + H * 1.33} ${-W * .86 * r} ${15.5 + H * 1.33} ${-W} -6`;
  const d = top + bot + 'Z';
  el.mouthFill.setAttribute('d', d); el.mouthClipPath.setAttribute('d', d); el.mouthLine.setAttribute('d', d);
  const lip = 10 - m.o * 12, low = 10 + H;
  el.tongue.setAttribute('cy', low + 10 - m.t * H * .45);
  el.teeth.setAttribute('y', lip - 6); el.teeth.setAttribute('height', 24 + m.f * 12);
  el.gap.setAttribute('d', `M0 ${lip}V${lip + 18 + m.f * 12}`);
}
let prev = 0;
function frame(ms) {
  const t = ms / 1000, dt = Math.min(.05, t - prev || .016); prev = t;
  const target = now ? mouthAt(now.track, (ctx.currentTime - now.start) * now.rate + .03 + S.sync / 1000) : REST;
  const k = 1 - Math.exp(-dt / .032);
  for (const n in m) m[n] = mix(m[n], target[n], n === 'o' && target.o === 0 ? 1 - Math.exp(-dt / .018) : k);
  drawMouth();
  bounce = mix(bounce, target.o, 1 - Math.exp(-dt / .16));
  const breath = Math.sin(t * (awake ? 1.7 : 1.1)), sway = Math.sin(t * .7);
  el.head.setAttribute('transform', `translate(0 ${awake ? breath * 3 - bounce * 12 : 26 + breath * 5}) rotate(${awake ? sway * 1.6 + (now ? Math.sin(t * 2.3) * 1.4 : 0) : 7} 500 720)`);
  el.earL.setAttribute('transform', `rotate(${sway * 2 - bounce * 5 - (awake ? 0 : 12)} 420 250)`);
  el.earR.setAttribute('transform', `rotate(${-sway * 2 + bounce * 6 + (awake ? 0 : 8)} 590 250)`);
  el.bodyG.setAttribute('transform', `translate(0 ${breath * 2})`);
  wave = mix(wave, t < waveUntil ? 1 : 0, 1 - Math.exp(-dt / .15));
  el.armR.style.display = wave < .02 ? 'none' : '';
  el.armR.setAttribute('transform', `rotate(${(1 - wave) * 120 + wave * Math.sin(t * 9) * 9} 640 880)`);
  if (t > lookAt) { look = now || Math.random() < .6 ? [0, 0] : [Math.random() * 16 - 8, Math.random() * 10 - 5]; lookAt = t + 1.5 + Math.random() * 3; }
  el.pupils.setAttribute('transform', `translate(${look[0]} ${look[1]})`);
  if (t > blinkAt + .13) blinkAt = t + 2 + Math.random() * 3.5;
  const shut = !awake || t > blinkAt;
  if (shut !== eyesShut) { eyesShut = shut; el.open.style.display = shut ? 'none' : ''; el.shut.style.display = shut ? '' : 'none'; }
  el.brows.setAttribute('transform', `translate(0 ${-bounce * 14})`);
  requestAnimationFrame(frame);
}
$('flowers').innerHTML = [[90, 800, '#fff'], [210, 850, '#ffd75e'], [330, 790, '#f58f7c'], [1290, 800, '#ffd75e'], [1410, 850, '#fff'], [1520, 800, '#f58f7c'], [1190, 860, '#fff'], [430, 865, '#fff']]
  .map(([x, y, c]) => `<g transform="translate(${x} ${y})" fill="${c}">${[0, 72, 144, 216, 288].map(a => `<circle r="9" cy="-12" transform="rotate(${a})"/>`).join('')}<circle r="7" fill="#e79a2f"/></g>`).join('');

// ---------- Sound ----------
let ctx = null, now = null, turn = 0;
try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {} // play even with the iPhone's silent switch on
function unlock() {
  ctx ||= new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}
function play(clip, mine) {
  return new Promise(done => {
    if (mine !== turn) return done();
    const src = ctx.createBufferSource(); src.buffer = clip.buffer; src.playbackRate.value = clip.rate;
    src.connect(ctx.destination);
    const start = ctx.currentTime + .05;
    now = { track: clip.track, rate: clip.rate, start, src };
    src.onended = () => { if (now && now.src === src) now = null; done(); };
    src.start(start);
  });
}
function stop() { turn++; if (now) { try { now.src.stop(); } catch {} now = null; } }

// The built-in voice, running in the background on this device
const jobs = new Map(); let nextId = 1, worker, voiceReady = false, voiceBroken = false;
function startVoice() {
  try { worker = new Worker(new URL('voice-worker.js', location.href), { type: 'module' }); }
  catch { return broken('This browser is too old for the built-in voice.'); }
  worker.onerror = () => { if (!voiceReady) broken('The built-in voice could not start.'); };
  let step = 'download', watch;
  const expect = s => { step = s; clearTimeout(watch); watch = setTimeout(() => broken('It stopped at: ' + step + '.'), 90000); }; // never sit there silently
  worker.onmessage = ({ data: d }) => {
    if (voiceReady || d.type === 'ready' || d.type === 'broken') clearTimeout(watch); else expect(d.step || step);
    if (d.type === 'step') return;
    if (d.type === 'progress' && voiceReady) toast(d.value < 1 ? `Getting that voice ready: ${Math.round(d.value * 100)}%` : 'Nearly there');
    else if (d.type === 'progress') { $('bar').style.width = d.value * 92 + '%'; if (d.value === 1) $('wakeText').textContent = 'Nearly there'; }
    else if (d.type === 'ready') { if (!voiceReady) { voiceReady = true; voiceBroken = false; canWake(); keepOffline(); } else toast('That voice is ready'); }
    else if (d.type === 'broken') voiceReady ? toast('That voice did not load. Check the internet connection.') : broken(d.message);
    else { const j = jobs.get(d.id); jobs.delete(d.id); if (j) d.type === 'speech' ? j.ok(d) : j.no(new Error(d.message)); }
  };
  worker.postMessage({ voice: localVoice() });
}
// Once the voice is here, keep a copy of everything for next time
function keepOffline() { if ('serviceWorker' in navigator && location.hostname.endsWith('github.io')) navigator.serviceWorker.register('sw.js').catch(() => {}); }
const localVoice = () => S.voice === 'jenny' ? 'jenny' : 'cori';
function broken(message) {
  if (voiceReady || voiceBroken) return;
  voiceBroken = true; $('bar').style.width = '0';
  if (S.elKey) return canWake();
  $('wakeText').textContent = 'Try again'; $('wake').disabled = false; $('startNote').textContent = 'The voice did not start: ' + message.replace(/^Error: /, '');
}
function canWake() { $('wake').disabled = false; $('bar').style.width = '100%'; $('wakeText').textContent = `Wake up ${S.name}`; $('startNote').hidden = true; }

const clips = new Map();
function remember(key, make) {
  if (!clips.has(key)) {
    const p = make(); clips.set(key, p); p.catch(() => clips.delete(key));
    if (clips.size > 60) clips.delete(clips.keys().next().value);
  }
  return clips.get(key);
}
function builtIn(text) {
  const voice = localVoice(), pitch = +S.pitch;
  return remember(['v', voice, pitch, S.pace, text].join('|'), () => new Promise((ok, no) => {
    if (!voiceReady) return no(new Error('The built-in voice is not ready.'));
    const id = nextId++; jobs.set(id, { ok, no }); worker.postMessage({ id, text, voice, slowness: pitch / S.pace });
  }).then(d => {
    const buffer = ctx.createBuffer(1, d.audio.length, 22050); buffer.copyToChannel(d.audio, 0);
    return { buffer, rate: pitch, track: mouthTrack(d.sounds, d.audio, 22050) }; // playing it faster lifts the pitch, like a cartoon
  }));
}
function elevenLabs(text) {
  const voice = S.elVoice === 'other' ? S.elOther.trim() : S.elVoice;
  return remember(['el', voice, S.pace, text].join('|'), async () => {
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}/with-timestamps`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'xi-api-key': S.elKey.trim() },
      body: JSON.stringify({ text, model_id: 'eleven_flash_v2_5', language_code: 'en', voice_settings: { stability: .5, similarity_boost: .75, speed: Math.max(.7, Math.min(1.2, +S.pace + .15)) } }),
    });
    if (!res.ok) throw new Error(res.status === 401 ? 'ElevenLabs did not accept the key' : 'ElevenLabs answered with error ' + res.status);
    const d = await res.json(), bytes = Uint8Array.from(atob(d.audio_base64), c => c.charCodeAt(0));
    const buffer = await ctx.decodeAudioData(bytes.buffer), a = d.normalized_alignment || d.alignment || { characters: [] };
    const sounds = []; let at = 0;
    a.characters.forEach((c, i) => {
      const s = a.character_start_times_seconds[i], e = a.character_end_times_seconds[i], L = c.toLowerCase(), next = (a.characters[i + 1] || '').toLowerCase(), before = (a.characters[i - 1] || '').toLowerCase();
      if (s > at) sounds.push([',', s - at]);
      let k = LETTER[L] || (c === ' ' ? ' ' : ',');
      if (L === 't' && next === 'h') k = 'θ'; else if (L === 'h' && before === 't') k = 'θ';
      else if (L === 's' && next === 'h' || L === 'h' && 'sc'.includes(before || '-')) k = 'ʃ';
      else if (L === 'o' && next === 'o' || L === 'o' && before === 'o') k = 'u';
      else if (L === 'e' && !/[a-z]/.test(next) && /[a-z]/.test(before)) k = 'ː';
      sounds.push([k, Math.max(0, e - Math.max(at, s))]); at = Math.max(at, e);
    });
    return { buffer, rate: 1, track: mouthTrack(sounds, buffer.getChannelData(0), buffer.sampleRate) };
  });
}

function spoken(text) {
  let t = withName(text).replace(/\p{Extended_Pictographic}|\uFE0F|\u200D/gu, ' ').replace(/[’‘]/g, "'").replace(/[“”"()*_#]/g, ' ');
  for (const row of S.words.split('\n')) {
    const i = row.indexOf('='); if (i < 1) continue;
    const word = row.slice(0, i).trim(), as = row.slice(i + 1).trim(); if (!word || !as) continue;
    t = t.replace(new RegExp(`(?<![\\p{L}\\p{N}])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'giu'), () => as);
  }
  return t.replace(/\s+/g, ' ').trim();
}
// Sentence by sentence, so the first one starts as soon as it is ready
const sentences = t => (t.match(/[^.!?…]+[.!?…]*/g) || []).map(s => s.trim()).filter(s => /[\p{L}\p{N}]/u.test(s)).map(s => /[.!?…,]$/.test(s) ? s : s + '.');

async function say(text, settle = 0) {
  unlock(); stop();
  const mine = turn, clean = spoken(text); if (!clean) return;
  quiet(true);
  const parts = S.voice === 'el' ? [clean] : sentences(clean);
  let make = S.voice === 'el' && S.elKey ? elevenLabs : builtIn;
  if (S.voice === 'el' && !S.elKey) toast('Add your ElevenLabs key in Settings. Using the built-in voice.');
  const wait = new Promise(r => setTimeout(r, settle)); // let the keyboard slide away first
  const ready = parts.map(p => make(p).catch(e => {
    if (make === builtIn) throw e;
    toast(e.message + '. Using the built-in voice.'); return builtIn(p);
  }));
  ready.forEach(p => p.catch(() => {}));
  try {
    for (let i = 0; i < parts.length; i++) {
      const clip = await ready[i]; if (!i) await wait;
      if (mine !== turn) return;
      if (/\b(hello|hi|hiya|bye|goodbye|wave|morning)\b/i.test(parts[i])) waveUntil = performance.now() / 1000 + 2.4;
      await play(clip, mine);
      if (mine !== turn) return;
    }
  } catch (e) { toast('That line did not work. ' + e.message); }
  if (mine === turn) setTimeout(() => { if (mine === turn) quiet(false); }, 900);
}

// ---------- Controls ----------
let idle;
function quiet(on) {
  body.classList.toggle('quiet', on); clearTimeout(idle);
  if (!on) idle = setTimeout(() => { if (document.activeElement !== $('line') && $('settings').hidden && !body.classList.contains('removing')) body.classList.add('quiet'); }, 12000);
}
let toastTimer;
function toast(t) { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').hidden = true, 4500); }
function drawPhrases() {
  const box = $('phrases'); box.replaceChildren();
  const removing = body.classList.contains('removing');
  if (removing) { const b = document.createElement('button'); b.type = 'button'; b.className = 'finish'; b.textContent = 'Done removing'; b.onclick = () => { body.classList.remove('removing'); drawPhrases(); quiet(false); }; box.append(b); }
  S.phrases.forEach((p, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = (removing ? 'Remove: ' : '') + withName(p);
    b.onclick = () => { if (removing) { S.phrases = S.phrases.filter((_, j) => j !== i); save(); drawPhrases(); } else say(p); };
    box.append(b);
  });
}
function applyName() {
  document.querySelectorAll('[data-name]').forEach(e => e.textContent = S.name);
  $('line').placeholder = `Type what ${S.name} should say`; $('line').setAttribute('aria-label', `What ${S.name} should say`);
  document.title = S.name === 'Bingey' ? 'Bingey the rabbit' : S.name; drawPhrases();
  if (voiceReady) $('wakeText').textContent = `Wake up ${S.name}`;
}
$('wake').onclick = () => {
  if (voiceBroken && !S.elKey) return location.reload();
  unlock(); awake = true; body.classList.remove('asleep'); $('start').hidden = true; $('controls').hidden = false; stayOn();
  say('Hello! It\'s me, {name}!').then(prepare);
};
async function prepare() { // get saved phrases ready so they start at once
  for (const p of [...S.phrases]) for (const s of sentences(spoken(p))) {
    while (jobs.size || now || document.activeElement === $('line')) await new Promise(r => setTimeout(r, 400));
    if (S.voice === 'el') return;
    await builtIn(s).catch(() => {});
  }
}
$('say').onsubmit = e => {
  e.preventDefault(); const t = $('line').value.trim(); if (!t) return;
  const typing = body.classList.contains('typing');
  $('line').value = ''; $('line').blur(); say(t, typing ? 450 : 0);
};
$('keep').onpointerdown = e => e.preventDefault(); // keep the keyboard up
$('keep').onclick = () => {
  const t = $('line').value.trim(); if (!t) return toast('Type a phrase first, then press the plus to save it.');
  if (!S.phrases.includes(t)) { S.phrases = [t, ...S.phrases]; save(); drawPhrases(); }
  $('line').value = ''; toast('Saved');
};
app.addEventListener('pointerdown', e => {
  if (!awake || !$('settings').hidden) return;
  if (now && !e.target.closest('#controls')) { stop(); quiet(false); }
  else if (body.classList.contains('quiet') && !jobs.size) quiet(false);
  else if (!body.classList.contains('quiet')) { if (!e.target.closest('#controls')) $('line').blur(); quiet(false); }
});
$('line').onfocus = () => quiet(false);
let pause;
$('line').addEventListener('input', () => { // start working on the line during a pause in typing, so it is ready when sent
  clearTimeout(pause); if (S.voice === 'el') return;
  pause = setTimeout(async () => {
    const t = $('line').value;
    for (const s of sentences(spoken(t))) { if (jobs.size || $('line').value !== t) return; await builtIn(s).catch(() => {}); }
  }, 500);
});

const FIELDS = ['name', 'voice', 'pitch', 'pace', 'sync', 'background', 'words', 'elKey', 'elVoice', 'elOther'];
function labels() {
  $('pitchOut').textContent = Math.round((S.pitch - 1) * 100) + '% up';
  $('paceOut').textContent = S.pace < .65 ? 'slow' : S.pace < .9 ? 'gentle' : 'brisk';
  $('syncOut').textContent = +S.sync ? `${Math.abs(S.sync / 1000).toFixed(2)} s ${S.sync > 0 ? 'earlier' : 'later'}` : 'as is';
  $('elOther').hidden = S.elVoice !== 'other'; body.dataset.scene = S.background;
}
for (const f of FIELDS) {
  $(f).value = S[f];
  $(f).oninput = () => { S[f] = $(f).type === 'range' ? +$(f).value : $(f).value; if (f === 'name') { S.name = S.name.trim() || 'Bingey'; applyName(); } save(); labels(); if (f === 'voice' && voiceReady && S.voice !== 'el') worker.postMessage({ voice: localVoice() }); };
}
$('settingsBtn').onclick = () => { stop(); $('settings').hidden = false; };
$('closeSettings').onclick = () => { $('settings').hidden = true; body.classList.remove('removing'); drawPhrases(); quiet(false); prepare(); };
$('test').onclick = () => { $('settings').hidden = true; say('Hello! It\'s me, {name}. Shall we play a game?').then(() => { if (!now) $('settings').hidden = false; }); };
$('editPhrases').onclick = () => { $('settings').hidden = true; body.classList.add('removing'); drawPhrases(); quiet(false); };

// Fit the stage to whatever the on-screen keyboard leaves
function fit() {
  const v = window.visualViewport; if (!v) return;
  app.style.height = v.height + 'px'; app.style.top = v.offsetTop + 'px';
  body.classList.toggle('typing', document.activeElement === $('line') && v.height < 330);
}
if (window.visualViewport) { visualViewport.addEventListener('resize', fit); visualViewport.addEventListener('scroll', fit); }
$('line').addEventListener('focus', () => setTimeout(fit, 350)); $('line').addEventListener('blur', () => setTimeout(fit, 50));

let lock;
async function stayOn() { try { lock = await navigator.wakeLock.request('screen'); } catch {} }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && awake) { stayOn(); if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); } });

body.classList.add('asleep'); labels(); applyName(); fit(); requestAnimationFrame(frame); startVoice();
}
