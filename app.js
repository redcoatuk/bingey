{
const $ = id => document.getElementById(id);
const app = $('app'), body = document.body;

// ---------- Settings, kept only on this device ----------
const DEFAULTS = {
  name: 'Bingey', voice: 'cori', pitch: 1.25, pace: 0.6, slower: true, sync: 0, background: 'meadow', words: 'Bingey = Bingy',
  elKey: '', elVoice: 'h5EerLZbdVHFXe9rEGjM', elOther: '',
  phrases: ['Hello! It\'s me, {name}!', 'Shoes on, let\'s go!', 'Well done! That was brilliant!', 'Time to wash our hands.', 'Would you like a drink?', 'Dinner time! Come and sit with me.', 'Let\'s brush our teeth.', 'It\'s bath time. Splish, splash!', 'Can I have a wave?', 'Night night. Sleep well.'],
  friendName: '', friendPitch: 1.4, pause: 5, praise: '{word}! Well done, {friend}!',
  turns: ['mama', 'dada', 'more', 'ball', 'up', 'bye bye'].map(word => ({ ask: '', word })),
};
let S = { ...DEFAULTS };
try {
  const saved = JSON.parse(localStorage.getItem('rabbit-settings') || '{}');
  if (!saved.slower && saved.pace === .75) delete saved.pace; // the old usual pace was a little fast, so move on to the new one
  S = { ...DEFAULTS, ...saved };
} catch {}
const save = () => { try { localStorage.setItem('rabbit-settings', JSON.stringify(S)); } catch {} };
const withName = t => t.replaceAll('{name}', S.name);
const friendName = () => S.friendName.trim();
const question = t => t.ask || `Can you say ${t.word}?`;
const praise = t => (friendName() ? S.praise.replaceAll('{friend}', friendName()) : S.praise.replace(/,?\s*\{friend\}/g, '')).replaceAll('{word}', t.word);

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
const el = Object.fromEntries(['head', 'earL', 'earR', 'armR', 'pupils', 'open', 'shut', 'brows', 'bodyG', 'mouthFill', 'mouthClipPath', 'mouthLine', 'tongue', 'teeth', 'gap', 'fHead', 'fBody', 'fPupils', 'fOpen', 'fShut', 'fBrows'].map(i => [i, $(i)]));
const fEl = { mouthFill: $('fMouthFill'), mouthClipPath: $('fMouthClipPath'), mouthLine: $('fMouthLine'), tongue: $('fTongue'), teeth: $('fTeeth'), gap: $('fGap') };
const m = { o: 0, w: 0, t: 0, f: 0 }, fm = { ...m };
let scene = null; // while taking turns: 'ask', 'friend', 'wait' or 'praise'
let awake = false, blinkAt = 2, wave = 0, waveUntil = 0, bounce = 0, look = [0, 0], lookAt = 3, eyesShut = null;
const mix = (a, b, k) => a + (b - a) * k;
function drawMouth(el, m) {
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
  const heard = now ? mouthAt(now.track, (ctx.currentTime - now.start) * now.rate + .03 + S.sync / 1000) : REST;
  const target = now && now.friend ? REST : heard;
  const follow = (m, target) => { for (const n in m) m[n] = mix(m[n], target[n], 1 - Math.exp(-dt / (n === 'o' && target.o === 0 ? .018 : .032))); };
  follow(m, target); drawMouth(el, m);
  bounce = mix(bounce, target.o, 1 - Math.exp(-dt / .16));
  const breath = Math.sin(t * (awake ? 1.7 : 1.1)), sway = Math.sin(t * .7);
  el.head.setAttribute('transform', `translate(0 ${awake ? breath * 3 - bounce * 12 : 26 + breath * 5}) rotate(${awake ? sway * 1.6 + (now ? Math.sin(t * 2.3) * 1.4 : 0) : 7} 500 720)`);
  el.earL.setAttribute('transform', `rotate(${sway * 2 - bounce * 5 - (awake ? 0 : 12)} 420 250)`);
  el.earR.setAttribute('transform', `rotate(${-sway * 2 + bounce * 6 + (awake ? 0 : 8)} 590 250)`);
  el.bodyG.setAttribute('transform', `translate(0 ${breath * 2})`);
  wave = mix(wave, t < waveUntil ? 1 : 0, 1 - Math.exp(-dt / .15));
  el.armR.style.display = wave < .02 ? 'none' : '';
  el.armR.setAttribute('transform', `rotate(${(1 - wave) * 120 + wave * Math.sin(t * 9) * 9} 640 880)`);
  if (scene === 'friend') { look = innerWidth > innerHeight ? [15, 0] : [0, -14]; lookAt = t + .4; }
  else if (t > lookAt) { look = now || Math.random() < .6 ? [0, 0] : [Math.random() * 16 - 8, Math.random() * 10 - 5]; lookAt = t + 1.5 + Math.random() * 3; }
  el.pupils.setAttribute('transform', `translate(${look[0]} ${look[1]})`);
  if (t > blinkAt + .13) blinkAt = t + 2 + Math.random() * 3.5;
  const shut = !awake || t > blinkAt;
  if (shut !== eyesShut) { eyesShut = shut; el.open.style.display = shut ? 'none' : ''; el.shut.style.display = shut ? '' : 'none'; }
  el.brows.setAttribute('transform', `translate(0 ${-bounce * 14})`);
  if (scene && scene !== 'ask') drawFriend(t, dt, now && now.friend ? heard : REST);
  requestAnimationFrame(frame);
}
let fBounce = 0;
function drawFriend(t, dt, said) {
  const big = { ...said, o: Math.min(1.15, said.o * 1.3) }; // open wider than the rabbit, so the shape is easy to copy
  for (const n in fm) fm[n] = mix(fm[n], big[n], 1 - Math.exp(-dt / (n === 'o' && big.o === 0 ? .022 : .045)));
  drawMouth(fEl, fm);
  fBounce = mix(fBounce, big.o, 1 - Math.exp(-dt / .16));
  const happy = scene === 'praise', blink = Math.abs(t % 4.3 - 2) < .065;
  el.fHead.setAttribute('transform', `translate(0 ${Math.sin(t * 1.7) * 3 - fBounce * 6}) rotate(${Math.sin(t * .8) * (happy ? 3 : 1.2)} 400 620)`);
  el.fBody.setAttribute('transform', `translate(0 ${Math.sin(t * 1.7) * 2})`);
  el.fBrows.setAttribute('transform', `translate(0 ${-fBounce * 10})`);
  el.fOpen.style.display = happy || blink ? 'none' : ''; el.fShut.style.display = happy || blink ? '' : 'none';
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
function play(clip, mine, friend) {
  return new Promise(done => {
    if (mine !== turn) return done();
    const src = ctx.createBufferSource(); src.buffer = clip.buffer; src.playbackRate.value = clip.rate;
    src.connect(ctx.destination);
    const start = ctx.currentTime + .05;
    now = { track: clip.track, rate: clip.rate, start, src, friend };
    src.onended = () => { if (now && now.src === src) now = null; done(); };
    src.start(start);
  });
}
function setScene(s) { scene = s; body.classList.toggle('together', !!s && s !== 'ask'); }
let busy = false; // from the moment a line is asked for until it has been said
function stop() { turn++; busy = false; setScene(null); if (now) { try { now.src.stop(); } catch {} now = null; } }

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
    if (clips.size > 120) clips.delete(clips.keys().next().value);
  }
  return clips.get(key);
}
function builtIn(text, friend) {
  const voice = localVoice(), pitch = friend ? +S.friendPitch : +S.pitch, pace = friend ? Math.min(S.pace, .65) : S.pace; // the friend speaks slowly
  return remember(['v', voice, pitch, pace, text].join('|'), () => new Promise((ok, no) => {
    if (!voiceReady) return no(new Error('The built-in voice is not ready.'));
    const id = nextId++; jobs.set(id, { ok, no }); worker.postMessage({ id, text, voice, slowness: pitch / pace });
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

// Start making a line, and hand back its sentences so they can be played later
function makeLine(text, friend) {
  const clean = spoken(text), el = S.voice === 'el' && S.elKey && !(friend && voiceReady), make = el ? elevenLabs : builtIn;
  const parts = el ? [clean] : sentences(clean);
  const ready = parts.map(p => make(p, friend).catch(e => {
    if (!el) throw e;
    toast(e.message + '. Using the built-in voice.'); return builtIn(p, friend);
  }));
  ready.forEach(p => p.catch(() => {}));
  return { parts, ready, friend };
}
async function playLine({ parts, ready, friend }, mine, wait) {
  for (let i = 0; i < parts.length; i++) {
    const clip = await ready[i]; if (!i) await wait;
    if (mine !== turn) return;
    if (!friend && /\b(hello|hi|hiya|bye|goodbye|wave|morning)\b/i.test(parts[i])) waveUntil = performance.now() / 1000 + 2.4;
    await play(clip, mine, friend);
    if (mine !== turn) return;
  }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function perform(script) {
  unlock(); stop();
  const mine = turn; busy = true; quiet(true); $('toast').hidden = true;
  if (S.voice === 'el' && !S.elKey) toast('Add your ElevenLabs key in Settings. Using the built-in voice.');
  try { await script(mine); } catch (e) { if (mine === turn) toast('That line did not work. ' + e.message); }
  if (mine !== turn) return;
  busy = false; setScene(null); setTimeout(() => { if (mine === turn) quiet(false); }, 900);
}
// settle: let the keyboard slide away first
async function say(text, settle = 0) {
  if (spoken(text)) await perform(mine => playLine(makeLine(text), mine, sleep(settle)));
}
// The rabbit asks, the friend says the word, there is a quiet gap to have a go, then the rabbit is pleased
async function takeTurns(t, settle = 0) {
  await perform(async mine => {
    const ask = makeLine(question(t)), word = makeLine(t.word, true), after = makeLine(praise(t));
    setScene('ask'); await playLine(ask, mine, sleep(settle));
    await word.ready[0]; if (mine !== turn) return;
    setScene('friend'); await playLine(word, mine, sleep(900)); if (mine !== turn) return;
    setScene('wait'); await sleep(S.pause * 1000); if (mine !== turn) return;
    setScene('praise'); await playLine(after, mine); await sleep(700);
  });
}

// ---------- Controls ----------
let idle;
const quarters = matchMedia('(orientation:landscape) and (min-width:900px) and (min-height:600px)'); // controls at the sides, not below
const typingIn = () => ['line', 'ask', 'word'].includes(document.activeElement && document.activeElement.id);
function quiet(on) {
  body.classList.toggle('quiet', on); clearTimeout(idle);
  if (on) $('view').scrollTo({ top: 0, behavior: 'smooth' });
  else if (!quarters.matches) idle = setTimeout(() => body.classList.add('quiet'), 12000); // hides the arrow
}
let toastTimer;
function toast(t) { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').hidden = true, 4500); }
let removing = null; // 'phrases' or 'turns' while taking saved ones away
function drawPhrases() {
  drawSaved('phrases', withName, say);
  drawSaved('turns', t => (t.ask ? withName(t.ask) + ' ' : '') + t.word, takeTurns);
}
function drawSaved(list, label, run) {
  const box = $(list), off = removing === list; box.replaceChildren(); box.classList.toggle('removing', off);
  const add = (text, act) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.onclick = act; box.append(b); return b; };
  if (off) add('Done removing', () => { removing = null; drawPhrases(); }).className = 'finish';
  S[list].forEach((p, i) => add((off ? 'Remove: ' : '') + label(p), () => { if (off) { S[list] = S[list].filter((_, j) => j !== i); save(); drawPhrases(); } else run(p, settle()); }));
}
function applyName() {
  document.querySelectorAll('[data-name]').forEach(e => e.textContent = S.name);
  $('sayTitle').textContent = `${S.name} says`; $('line').placeholder = 'Type a line'; $('line').setAttribute('aria-label', `What ${S.name} should say`);
  const friend = friendName() || 'Friend';
  $('ask').placeholder = `${S.name}: Can you say…?`; $('ask').setAttribute('aria-label', `What ${S.name} asks`);
  $('word').placeholder = `${friend}: mama`; $('word').setAttribute('aria-label', `The word ${friend} says`);
  document.title = S.name === 'Bingey' ? 'Bingey the rabbit' : S.name; drawPhrases();
  if (voiceReady) $('wakeText').textContent = `Wake up ${S.name}`;
}
$('wake').onclick = () => {
  if (voiceBroken && !S.elKey) return location.reload();
  unlock(); awake = true; body.classList.remove('asleep'); $('start').hidden = true; $('controls').hidden = $('down').hidden = false; stayOn();
  say('Hello! It\'s me, {name}!').then(prepare);
};
async function prepare() { // get saved phrases ready so they start at once
  const lines = [...S.phrases.map(p => [p]), ...S.turns.flatMap(t => [[question(t)], [t.word, true], [praise(t)]])];
  for (const [p, friend] of lines) for (const s of sentences(spoken(p))) {
    while (jobs.size || now || scene || typingIn()) await new Promise(r => setTimeout(r, 400));
    if (S.voice === 'el') return;
    await builtIn(s, friend).catch(() => {});
  }
}
$('down').onclick = () => $('view').scrollTo({ top: $('controls').offsetTop, behavior: 'smooth' });
$('up').onclick = () => { document.activeElement.blur(); $('view').scrollTo({ top: 0, behavior: 'smooth' }); };
// Put the keyboard away and give the screen a moment to settle before speaking
function settle() {
  const wait = typingIn() || $('view').scrollTop > 0; document.activeElement.blur(); return wait ? 650 : 0;
}
$('say').onsubmit = e => {
  e.preventDefault(); const t = $('line').value.trim(); if (!t) return;
  $('line').value = ''; say(t, settle());
};
for (const id of ['keep', 'keepTurn']) $(id).onpointerdown = e => e.preventDefault(); // keep the keyboard up
$('keep').onclick = () => {
  const t = $('line').value.trim(); if (!t) return toast('Type a phrase first, then press the plus to save it.');
  if (!S.phrases.includes(t)) { S.phrases = [t, ...S.phrases]; save(); drawPhrases(); }
  $('line').value = ''; toast('Saved');
};
function typedTurn() { // the two boxes, or nothing if there is no word yet
  const word = $('word').value.trim(), ask = $('ask').value.trim();
  if (/[\p{L}\p{N}]/u.test(word)) { $('ask').value = $('word').value = ''; return { ask, word }; }
  toast(`Type the word for ${friendName() || 'the friend'} to say.`); $('word').focus();
}
$('turn').onsubmit = e => { e.preventDefault(); const t = typedTurn(); if (t) takeTurns(t, settle()); };
$('keepTurn').onclick = () => {
  const t = typedTurn(); if (!t) return;
  if (!S.turns.some(x => x.ask === t.ask && x.word === t.word)) { S.turns = [t, ...S.turns]; save(); drawPhrases(); }
  toast('Saved');
};
app.addEventListener('pointerdown', e => {
  if (!awake || !$('settings').hidden) return;
  if (e.target.closest('#controls .card, #down')) return;
  if (busy) { stop(); quiet(false); }
  else if (body.classList.contains('quiet')) quiet(false);
  else if (typingIn()) document.activeElement.blur();
  else quiet(quarters.matches); // at the sides, a tap on the rabbit clears the screen for the TV
});
for (const i of ['line', 'ask', 'word']) $(i).onfocus = () => quiet(false);
let pause;
$('line').addEventListener('input', () => { // start working on the line during a pause in typing, so it is ready when sent
  clearTimeout(pause); if (S.voice === 'el') return;
  pause = setTimeout(async () => {
    const t = $('line').value;
    for (const s of sentences(spoken(t))) { if (jobs.size || $('line').value !== t) return; await builtIn(s).catch(() => {}); }
  }, 500);
});

const FIELDS = ['name', 'voice', 'pitch', 'pace', 'sync', 'background', 'words', 'elKey', 'elVoice', 'elOther', 'friendName', 'friendPitch', 'pause', 'praise'];
function labels() {
  $('pitchOut').textContent = Math.round((S.pitch - 1) * 100) + '% up';
  $('paceOut').textContent = S.pace < .5 ? 'very slow' : S.pace < .65 ? 'slow' : S.pace < .9 ? 'gentle' : 'brisk';
  $('syncOut').textContent = +S.sync ? `${Math.abs(S.sync / 1000).toFixed(2)} s ${S.sync > 0 ? 'earlier' : 'later'}` : 'as is';
  $('friendPitchOut').textContent = Math.round((S.friendPitch - 1) * 100) + '% up'; $('pauseOut').textContent = S.pause + ' seconds';
  $('elOther').hidden = S.elVoice !== 'other'; body.dataset.scene = S.background;
}
for (const f of FIELDS) {
  $(f).value = S[f];
  $(f).oninput = () => { S[f] = $(f).type === 'range' ? +$(f).value : $(f).value; if (f === 'name') { S.name = S.name.trim() || 'Bingey'; applyName(); } if (f === 'friendName') applyName(); save(); labels(); if (f === 'voice' && voiceReady && S.voice !== 'el') worker.postMessage({ voice: localVoice() }); };
}
$('settingsBtn').onclick = () => { stop(); $('settings').hidden = false; };
$('closeSettings').onclick = () => { $('settings').hidden = true; quiet(false); prepare(); };
$('test').onclick = () => { $('settings').hidden = true; say('Hello! It\'s me, {name}. Shall we play a game?').then(() => { if (!now) $('settings').hidden = false; }); };
for (const [id, list] of [['editPhrases', 'phrases'], ['editTurns', 'turns']]) $(id).onclick = () => { $('settings').hidden = true; removing = list; drawPhrases(); quiet(false); $(list).parentElement.scrollIntoView(); };

// Fit the stage to whatever the on-screen keyboard leaves
function fit() {
  const v = window.visualViewport; if (!v) return;
  app.style.height = v.height + 'px'; app.style.top = v.offsetTop + 'px';
  if (!typingIn()) app.style.setProperty('--full', v.height + 'px'); // the stage keeps its size while the keyboard is up
  else if (!quarters.matches) document.activeElement.closest('form').scrollIntoView({ block: 'start' });
}
if (window.visualViewport) { visualViewport.addEventListener('resize', fit); visualViewport.addEventListener('scroll', fit); }
for (const i of ['line', 'ask', 'word']) { $(i).addEventListener('focus', () => setTimeout(fit, 350)); $(i).addEventListener('blur', () => setTimeout(fit, 50)); }

let lock;
async function stayOn() { try { lock = await navigator.wakeLock.request('screen'); } catch {} }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && awake) { stayOn(); if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); } });

body.classList.add('asleep'); labels(); applyName(); fit(); requestAnimationFrame(frame); startVoice();
}
