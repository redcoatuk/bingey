# Bingey

A talking cartoon rabbit for a phone, tablet or TV. Type a line, or tap a saved phrase, and the rabbit says it with its mouth moving in time.

- The voice runs on the device. Nothing you type is sent anywhere, and there is no account.
- Under "Take turns", the rabbit asks for a word, a cartoon friend says it slowly in a window, there is a quiet gap to have a go, then the rabbit says well done.
- On a tablet held sideways the controls sit down the left and right edges, and stage curtains take their place while anyone talks. Otherwise the controls are below the stage: scroll down.
- Settings, names and saved phrases stay in the browser on that device.
- ElevenLabs is optional. The key is typed into Settings and kept on that device only; never put a key in this repository.

It is plain HTML, CSS and JavaScript with no build step. `app.js` draws the rabbit and moves the mouth, `voice-worker.js` makes the speech, and `sw.js` keeps a copy for use without internet.

## Credits

- Voices: [Piper](https://github.com/rhasspy/piper) `en_GB-cori-medium` by [Bryce Beattie](https://brycebeattie.com/files/tts/), from LibriVox recordings (public domain), and `en_GB-jenny_dioco-medium` from the [Jenny (Dioco) dataset](https://github.com/dioco-group/jenny-tts-dataset). Both are half-precision copies from [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx), changed to also give the length of each sound.
- [phonemizer.js](https://github.com/xenova/phonemizer.js) (Apache 2.0), which includes [eSpeak NG](https://github.com/espeak-ng/espeak-ng) (GPL 3).
- [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) 1.20.1 (MIT).
