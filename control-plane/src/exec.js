const { spawn } = require('child_process');

function resolveBinary(command) {
  if (process.platform === 'win32' && command === 'npm') {
    return { bin: 'npm.cmd', shell: true };
  }
  return { bin: command, shell: false };
}

function runCommand(command, args = [], options = {}) {
  const { cwd, onLine, env } = options;
  const { bin, shell } = resolveBinary(command);

  return new Promise((resolve) => {
    const child = spawn(bin, args, {
      cwd,
      shell,
      env: { ...process.env, ...env },
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';

    const emitLines = (chunk, streamName) => {
      const text = chunk.toString('utf8');
      if (streamName === 'stdout') stdout += text;
      else stderr += text;

      if (onLine) {
        const lines = text.replace(/\r\n/g, '\n').split('\n');
        for (const line of lines) {
          if (line.length > 0) {
            onLine(line, streamName);
          }
        }
      }
    };

    child.stdout.on('data', (chunk) => emitLines(chunk, 'stdout'));
    child.stderr.on('data', (chunk) => emitLines(chunk, 'stderr'));

    child.on('error', (err) => {
      if (onLine) onLine(err.message, 'stderr');
      resolve({ code: 1, stdout, stderr: `${stderr}\n${err.message}`.trim() });
    });

    child.on('close', (code) => {
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

async function execCapture(command, args = [], cwd = undefined) {
  return runCommand(command, args, { cwd });
}

module.exports = {
  runCommand,
  execCapture,
};
