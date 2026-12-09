const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { test } = require('node:test');
const { cameraUrl, makeParser, openCamera } = require('../desktop/camera.cjs');

const markerFrame = Buffer.from([0xff, 0xd8, 0x01, 0xff, 0xd9]);
const part = Buffer.concat([Buffer.from('--frame\r\nContent-Type: image/jpeg\r\n\r\n'), markerFrame, Buffer.from('\r\n')]);

test('normalizes PresenceLink root URLs and accepts a full endpoint', () => {
  assert.equal(cameraUrl('192.168.1.42:5000').href, 'http://192.168.1.42:5000/video_feed');
  assert.equal(cameraUrl('https://example.test:5000/video_feed?t=1#view').href, 'https://example.test:5000/video_feed?t=1');
  assert.throws(() => cameraUrl('file:///camera.html'), /HTTP or HTTPS/);
  assert.throws(() => cameraUrl('http://user:pass@example.test'), /without credentials/);
});

test('parses the upstream multipart response across arbitrary chunk boundaries', () => {
  const frames = [];
  const parse = makeParser('multipart/x-mixed-replace; boundary="frame"', frame => frames.push(frame));
  const stream = Buffer.concat([part, part, Buffer.from('--frame--\r\n')]);
  for (let pos = 0; pos < stream.length; pos += 3) parse(stream.subarray(pos, pos + 3));
  assert.deepEqual(frames, [markerFrame, markerFrame]);
});

test('rejects a successful response that carries HTML instead of MJPEG', async t => {
  const url = await fixture(t, (_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html' });
    response.end('<h1>Camera page</h1>');
  });

  await new Promise((resolve, reject) => {
    const stop = openCamera(url, {
      timeoutMs: 300,
      onFrame: () => reject(new Error('Unexpected image')),
      onError: message => {
        assert.match(message, /did not return an MJPEG stream/);
        resolve();
      },
    });
    t.after(stop);
  });
});

test('reports loss of frames when a connected upstream stops sending', async t => {
  const url = await fixture(t, (_request, response) => {
    response.writeHead(200, { 'Content-Type': 'multipart/x-mixed-replace; boundary=frame' });
    response.write(part);
    response.write(part);
  });

  await new Promise((resolve, reject) => {
    let delivered = false;
    const stop = openCamera(url, {
      timeoutMs: 400,
      onFrame: frame => {
        assert.deepEqual(frame, markerFrame);
        delivered = true;
      },
      onError: message => {
        if (!delivered) return reject(new Error('No frame was delivered before the timeout.'));
        assert.match(message, /No frames arrived/);
        resolve();
      },
    });
    t.after(stop);
  });
});

async function fixture(t, handler) {
  const server = createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return cameraUrl('http://127.0.0.1:' + server.address().port);
}
