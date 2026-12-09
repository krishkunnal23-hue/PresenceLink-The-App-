import { basicSetup } from 'codemirror';
import { EditorView, keymap } from '@codemirror/view';
import { indentWithTab } from '@codemirror/commands';
import { indentUnit, syntaxHighlighting } from '@codemirror/language';
import { javascript } from '@codemirror/lang-javascript';
import { oneDarkHighlightStyle } from '@codemirror/theme-one-dark';
import './local-camera.js';
import './style.css';

const byId = (id) => document.getElementById(id);
const starter = `// Find the longest word in a string.
function longestWord(text) {
  const words = text.trim().split(/\\s+/);
  let longest = "";

  for (const word of words) {
    if (word.length > longest.length) {
      longest = word;
    }
  }

  return longest;
}

console.log(longestWord("write clear code"));
`;

const theme = EditorView.theme({
  '&': { color: '#eee4db', backgroundColor: '#211d1b' },
  '.cm-scroller': { fontFamily: 'var(--mono)', fontSize: '14px', lineHeight: '1.75' },
  '.cm-content': { padding: '14px 0', caretColor: '#ffcbad' },
  '.cm-line': { padding: '0 12px' },
  '.cm-gutters': { backgroundColor: '#211d1b', color: '#a79588', border: 'none', paddingRight: '4px' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: '#312720' },
  '&.cm-focused': { outline: 'none' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': { background: '#594436' },
  '.cm-panels': { backgroundColor: '#302722', color: '#eee4db' },
}, { dark: true });

const draftKey = 'presencelink.solution.js';
let initialCode = starter;
try {
  initialCode = localStorage.getItem(draftKey) ?? starter;
} catch {
  // The editor remains usable when storage is unavailable.
}

function updatePosition(state) {
  const head = state.selection.main.head;
  const line = state.doc.lineAt(head);
  byId('position').textContent = 'Ln ' + line.number + ', Col ' + (head - line.from + 1);
}

const editor = new EditorView({
  doc: initialCode,
  parent: byId('editor'),
  extensions: [
    basicSetup, javascript(), theme, syntaxHighlighting(oneDarkHighlightStyle),
    indentUnit.of('  '), keymap.of([indentWithTab]),
    EditorView.contentAttributes.of({ 'aria-label': 'JavaScript code editor' }),
    EditorView.updateListener.of(update => {
      if (update.docChanged || update.selectionSet) updatePosition(update.state);
      if (update.docChanged) {
        try {
          localStorage.setItem(draftKey, update.state.doc.toString());
        } catch {
          // Saving to a file is still available.
        }
      }
    }),
  ],
});

const output = byId('output');
const runButton = byId('run');

function setOutput(text, state = '') {
  output.textContent = text;
  output.dataset.state = state;
}

function runCode() {
  if (runButton.disabled) return;
  runButton.disabled = true;
  setOutput('Running…');
  const code = editor.state.doc.toString();
  const source = `
    const send = globalThis.postMessage.bind(globalThis);
    let lines = 0;
    function log(...args) {
      if (lines++ >= 100) return;
      const text = args.map(value => {
        if (typeof value === 'string') return value;
        try { return JSON.stringify(value) ?? String(value); }
        catch { return String(value); }
      }).join(' ');
      send({ text: text.slice(0, 1500) });
    }
    (async function (console) {
      ${code}
    })({ log, info: log, warn: log, error: log }).then(
      () => send({ done: true }),
      error => send({ done: true, error: error?.message || String(error) })
    );
  `;
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  const lines = [];
  let worker;
  let timeout;
  function finish(error) {
    clearTimeout(timeout);
    worker?.terminate();
    URL.revokeObjectURL(url);
    runButton.disabled = false;
    if (error) lines.push(error);
    setOutput(lines.join('\n') || 'Finished successfully.', error ? 'error' : 'success');
  }
  try {
    worker = new Worker(url);
    timeout = setTimeout(() => finish('Stopped after 3 seconds.'), 3000);
    worker.onmessage = ({ data }) => {
      if (!data || typeof data !== 'object') return;
      if (typeof data.text === 'string' && lines.length < 100) {
        lines.push(data.text.slice(0, 1500));
        setOutput(lines.join('\n'));
      }
      if (data.done === true) finish(typeof data.error === 'string' ? data.error.slice(0, 1500) : undefined);
    };
    worker.onerror = event => {
      event.preventDefault();
      finish(event.message || 'The JavaScript worker could not run.');
    };
  } catch (error) {
    finish(error.message);
  }
}

runButton.addEventListener('click', runCode);
document.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
    event.preventDefault();
    runCode();
  }
});
byId('clear').addEventListener('click', () => setOutput(''));
byId('save').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([editor.state.doc.toString()], { type: 'text/javascript' }));
  const download = document.createElement('a');
  download.href = url;
  download.download = 'solution.js';
  download.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

const camera = window.cameraFeed;
const badge = byId('badge');
const viewport = byId('viewport');
const frame = byId('live-frame');
const address = byId('address');
const note = byId('camera-note');
const connect = byId('connect');
const demo = byId('demo');
const message = byId('viewport-message');
const label = byId('image-label');
let requestId = 0;
let frameUrl;
let framePending = false;
let firstFrameTimer;

function clearFrame() {
  if (frameUrl) URL.revokeObjectURL(frameUrl);
  frameUrl = undefined;
  frame.removeAttribute('src');
}

function cameraState(state, details) {
  if (state !== 'connecting') clearTimeout(firstFrameTimer);
  const captions = { demo: 'Demo', connecting: 'Connecting', live: 'Live', error: 'Offline' };
  badge.dataset.state = state;
  badge.lastElementChild.textContent = captions[state];
  viewport.dataset.state = state;
  label.textContent = state === 'demo' ? 'DEMO CAMERA' : 'SECOND DEVICE';
  frame.hidden = state !== 'live';
  if (state !== 'live') clearFrame();
  demo.hidden = state === 'demo';
  connect.disabled = state === 'connecting';
  connect.textContent = state === 'connecting' ? 'Connecting…' : state === 'live' ? 'Reconnect' : state === 'error' ? 'Retry connection' : 'Connect camera';
  message.hidden = state !== 'connecting' && state !== 'error';
  message.textContent = state === 'connecting' ? 'Waiting for camera frames…' : 'Camera unavailable';
  note.dataset.error = String(state === 'error');
  note.textContent = details || 'Paste the Windows URL printed by the PresenceLink streamer.';
}

const removeCameraListener = camera?.onUpdate(update => {
  if (update.id !== requestId) return;
  if (update.error) {
    ++requestId;
    cameraState('error', update.error);
    return;
  }
  if (!update.frame || framePending) return;
  const id = update.id;
  const nextUrl = URL.createObjectURL(new Blob([update.frame], { type: 'image/jpeg' }));
  const nextFrame = new Image();
  framePending = true;
  nextFrame.src = nextUrl;
  nextFrame.decode().then(() => {
    if (id !== requestId) {
      URL.revokeObjectURL(nextUrl);
      return;
    }
    if (frameUrl) URL.revokeObjectURL(frameUrl);
    frameUrl = nextUrl;
    frame.src = frameUrl;
    if (viewport.dataset.state !== 'live') cameraState('live', 'Receiving video from the second device.');
  }).catch(() => URL.revokeObjectURL(nextUrl)).finally(() => {
    framePending = false;
  });
});

byId('camera-form').addEventListener('submit', async event => {
  event.preventDefault();
  const id = ++requestId;
  cameraState('connecting');
  firstFrameTimer = setTimeout(() => {
    if (id !== requestId) return;
    ++requestId;
    camera?.disconnect().catch(() => {});
    cameraState('error', 'No usable camera image arrived. Check the feed and try again.');
  }, 9000);
  try {
    if (!camera) throw new Error('Open the desktop app to connect to a camera.');
    await camera.connect(id, address.value.trim());
  } catch (error) {
    if (id === requestId) cameraState('error', error.message.replace(/^Error invoking remote method .*?Error:\s*/, ''));
  }
});

demo.addEventListener('click', () => {
  ++requestId;
  camera?.disconnect().catch(() => {});
  cameraState('demo');
});

byId('expand').addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await viewport.requestFullscreen();
  } catch {
    note.textContent = 'Fullscreen is unavailable in this window.';
  }
});

window.addEventListener('pagehide', () => {
  clearTimeout(firstFrameTimer);
  removeCameraListener?.();
  clearFrame();
  camera?.disconnect().catch(() => {});
}, { once: true });

updatePosition(editor.state);
