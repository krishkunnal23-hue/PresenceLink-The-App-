const { request: httpRequest } = require('node:http');
const { request: httpsRequest } = require('node:https');

const MAX_PART_BYTES = 8 * 1024 * 1024;

function cameraUrl(value) {
  if (typeof value !== 'string') throw new Error('Enter the camera URL.');
  const input = value.trim();
  if (!input || input.length > 2048) throw new Error('Enter the camera URL.');
  let url;
  try {
    url = new URL(input.includes('://') ? input : 'http://' + input);
  } catch {
    throw new Error('Enter a valid address such as http://192.168.1.42:5000.');
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('Use an HTTP or HTTPS camera URL without credentials.');
  }
  if (url.pathname === '/') url.pathname = '/video_feed';
  url.hash = '';
  return url;
}

function makeParser(contentType, onFrame) {
  const match = /^multipart\/x-mixed-replace\s*;.*?\bboundary\s*=\s*(?:"([^"]+)"|([^;\s]+))/i.exec(contentType || '');
  const boundary = match?.[1] || match?.[2];
  if (!boundary || boundary.length > 70 || /[\r\n]/.test(boundary)) {
    throw new Error('The address did not return an MJPEG stream.');
  }
  const delimiter = Buffer.from('--' + boundary);
  const nextPart = Buffer.from('\r\n--' + boundary);
  const endOfHeaders = Buffer.from('\r\n\r\n');
  let pending = Buffer.alloc(0);
  let started = false;

  return (chunk) => {
    pending = Buffer.concat([pending, chunk]);
    if (!started) {
      const first = pending.indexOf(delimiter);
      if (first < 0) {
        pending = pending.subarray(-delimiter.length);
        return;
      }
      pending = pending.subarray(first + delimiter.length);
      started = true;
    }

    let end;
    while ((end = pending.indexOf(nextPart)) >= 0) {
      const part = pending.subarray(0, end);
      pending = pending.subarray(end + nextPart.length);
      const headersEnd = part.indexOf(endOfHeaders);
      if (part.length > MAX_PART_BYTES) throw new Error('A camera frame exceeded the size limit.');
      if (headersEnd < 0 || !/\bcontent-type:\s*image\/jpeg\b/i.test(part.subarray(0, headersEnd).toString('ascii'))) continue;
      const frame = part.subarray(headersEnd + endOfHeaders.length);
      if (frame.length >= 4 && frame.readUInt16BE(0) === 0xffd8 && frame.readUInt16BE(frame.length - 2) === 0xffd9) {
        onFrame(frame);
      }
    }
    if (pending.length > MAX_PART_BYTES) throw new Error('A camera frame exceeded the size limit.');
  };
}

function openCamera(url, { onFrame, onError, timeoutMs = 7000 }) {
  const transport = url.protocol === 'https:' ? httpsRequest : httpRequest;
  let timer;
  let stopped = false;
  let lastFrameAt = 0;
  const request = transport(url, { headers: { Accept: 'multipart/x-mixed-replace' } }, response => {
    if (response.statusCode !== 200) {
      fail('Camera returned HTTP ' + response.statusCode + '. Check the stream address.');
      return;
    }

    try {
      const parse = makeParser(response.headers['content-type'], frame => {
        resetTimer();
        const now = Date.now();
        if (now - lastFrameAt >= 45) {
          lastFrameAt = now;
          onFrame(frame);
        }
      });
      response.on('data', chunk => {
        if (stopped) return;
        try {
          parse(chunk);
        } catch (error) {
          fail(error.message);
        }
      });
      response.on('end', () => fail('The camera ended the stream.'));
      response.on('error', () => fail('Connection to the camera was interrupted.'));
    } catch (error) {
      fail(error.message);
    }
  });

  function stop() {
    stopped = true;
    clearTimeout(timer);
    request.destroy();
  }

  function fail(message) {
    if (stopped) return;
    stop();
    onError(message);
  }

  function resetTimer() {
    clearTimeout(timer);
    timer = setTimeout(() => fail('No frames arrived. Check that the streamer is running and reachable.'), timeoutMs);
  }

  request.on('error', () => fail('Could not reach the camera. Check the address and Wi-Fi.'));
  resetTimer();
  request.end();
  return stop;
}

module.exports = { cameraUrl, makeParser, openCamera };
