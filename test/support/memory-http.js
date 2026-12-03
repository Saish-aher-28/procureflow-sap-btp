'use strict';

const { Duplex } = require('node:stream');

function decodeChunks(payload) {
  const chunks = [];
  let offset = 0;
  for (;;) {
    const boundary = payload.indexOf('\r\n', offset);
    if (boundary < 0) return;
    const size = Number.parseInt(payload.toString('ascii', offset, boundary), 16);
    if (!Number.isFinite(size)) throw new Error('Invalid chunked HTTP response.');
    if (size === 0) return Buffer.concat(chunks);
    offset = boundary + 2;
    if (payload.length < offset + size + 2) return;
    chunks.push(payload.subarray(offset, offset + size));
    offset += size + 2;
  }
}

// Exercise the Node HTTP parser and Express/CAP stack when sandbox policy prohibits listeners.
function request(server, path, method = 'GET', body, headers = {}) {
  return new Promise((resolve, reject) => {
    const frames = [];
    const stream = new Duplex({
      read() {},
      write(frame, _encoding, callback) {
        frames.push(frame);
        callback();
        try {
          const raw = Buffer.concat(frames);
          const separator = raw.indexOf('\r\n\r\n');
          if (separator < 0) return;
          const [statusLine, ...lines] = raw.toString('latin1', 0, separator).split('\r\n');
          const status = Number(statusLine.split(' ')[1]);
          const pairs = lines.map((line) => {
            const delimiter = line.indexOf(':');
            return [line.slice(0, delimiter), line.slice(delimiter + 1).trim()];
          });
          const responseHeaders = new Headers(pairs);
          const noBody = method === 'HEAD' || [204, 304].includes(status);
          let payload = raw.subarray(separator + 4);
          if (responseHeaders.get('transfer-encoding') === 'chunked') {
            payload = decodeChunks(payload);
            if (!payload) return;
          } else if (!noBody) {
            const size = responseHeaders.get('content-length');
            if (size === null || payload.length < Number(size)) return;
          }
          resolve(new Response(noBody ? null : payload, { status, headers: responseHeaders }));
          stream.destroy();
        } catch (error) {
          stream.destroy(error);
        }
      },
    });
    const timeout = setTimeout(
      () => stream.destroy(new Error('In-process HTTP response timed out.')),
      10000,
    );
    stream.on('close', () => clearTimeout(timeout));
    stream.on('error', reject);
    const json = body === undefined ? '' : JSON.stringify(body);
    const requestHeaders = new Headers({ host: 'localhost', connection: 'close', ...headers });
    if (body !== undefined) {
      requestHeaders.set('content-type', 'application/json');
      requestHeaders.set('content-length', String(Buffer.byteLength(json)));
    }
    const lines = [...requestHeaders].map(([key, value]) => key + ': ' + value);
    server.emit('connection', stream);
    stream.push(method + ' ' + path + ' HTTP/1.1\r\n' + lines.join('\r\n') + '\r\n\r\n' + json);
  });
}

module.exports = { request };
