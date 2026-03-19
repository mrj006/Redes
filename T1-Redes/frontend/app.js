// Navegacion de pestanas
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.tab).classList.add('active');
  });
});

// Configuracion comun de graficas Chart.js
function createChart(canvasId, label, color) {
  const ctx = document.getElementById(canvasId).getContext('2d');
  return new Chart(ctx, {
    type: 'line',
    data: {
      labels: [],
      datasets: [{
        label,
        data: [],
        borderColor: color,
        borderWidth: 1,
        pointRadius: 0,
        tension: 0
      }]
    },
    options: {
      animation: false,
      responsive: true,
      scales: {
        x: { display: false },
        y: { ticks: { color: '#888' }, grid: { color: '#222' } }
      },
      plugins: {
        legend: { display: false },
        zoom: {
          zoom: { wheel: { enabled: true }, pinch: { enabled: true }, mode: 'x' },
          pan: { enabled: true, mode: 'x' }
        }
      }
    }
  });
}

function updateChart(chart, data) {
  chart.data.labels = data.map((_, i) => i);
  chart.data.datasets[0].data = data;
  chart.update('none');
}

// Graficas Analizador
const analyzerTimeChart = createChart('analyzer-time', 'Amplitud', '#4ade80');
const analyzerFreqChart = createChart('analyzer-freq', 'Magnitud', '#60a5fa');

// Graficas Reproductor
const playerTimeChart = createChart('player-time', 'Amplitud', '#4ade80');
const playerFreqChart = createChart('player-freq', 'Magnitud', '#60a5fa');

// Graficas Comparador
const compRefChart   = createChart('comp-ref-freq',   'Referencia', '#f59e0b');
const compInputChart = createChart('comp-input-freq', 'Capturado',  '#ef4444');

// === ANALIZADOR ===
let analyzerWs = null;
let micStream = null;
let audioContext = null;

async function startMicCapture(ws) {
  micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
  audioContext = new AudioContext({ sampleRate: 44100 });
  const source = audioContext.createMediaStreamSource(micStream);
  await audioContext.audioWorklet.addModule('/mic-processor.js');
  const processor = new AudioWorkletNode(audioContext, 'mic-processor');
  source.connect(processor);
  processor.port.onmessage = (e) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(e.data.buffer);
    }
  };
}

function stopMicCapture() {
  if (micStream) { micStream.getTracks().forEach(t => t.stop()); micStream = null; }
  if (audioContext) { audioContext.close(); audioContext = null; }
}

document.getElementById('btn-start').addEventListener('click', async () => {
  analyzerWs = new WebSocket(`ws://${location.host}/ws/analyzer`);
  analyzerWs.binaryType = 'arraybuffer';
  analyzerWs.onmessage = (e) => {
    const frame = JSON.parse(e.data);
    updateChart(analyzerTimeChart, frame.time_domain);
    updateChart(analyzerFreqChart, frame.fft);
  };
  analyzerWs.onopen = async () => {
    await fetch('/analyze/start', { method: 'POST' });
    await startMicCapture(analyzerWs);
    document.getElementById('analyzer-status').textContent = 'Grabando...';
    document.getElementById('btn-start').disabled = true;
    document.getElementById('btn-stop').disabled = false;
    document.getElementById('btn-finish').disabled = false;
  };
});

document.getElementById('btn-stop').addEventListener('click', async () => {
  stopMicCapture();
  await fetch('/analyze/stop', { method: 'POST' });
  document.getElementById('analyzer-status').textContent = 'Pausado';
  document.getElementById('btn-stop').disabled = true;
  document.getElementById('btn-continue').disabled = false;
});

document.getElementById('btn-continue').addEventListener('click', async () => {
  await startMicCapture(analyzerWs);
  await fetch('/analyze/continue', { method: 'POST' });
  document.getElementById('analyzer-status').textContent = 'Grabando...';
  document.getElementById('btn-stop').disabled = false;
  document.getElementById('btn-continue').disabled = true;
});

document.getElementById('btn-finish').addEventListener('click', async () => {
  stopMicCapture();
  const res = await fetch('/analyze/finish', { method: 'POST' });
  const data = await res.json();
  const link = document.getElementById('download-link');
  link.href = data.url;
  link.download = 'captura.atm';
  link.style.display = 'inline';
  document.getElementById('analyzer-status').textContent = 'Finalizado. Archivo listo para descargar.';
  document.getElementById('btn-start').disabled = false;
  document.getElementById('btn-stop').disabled = true;
  document.getElementById('btn-continue').disabled = true;
  document.getElementById('btn-finish').disabled = true;
});

document.getElementById('wav-upload').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const body = await file.arrayBuffer();
  await fetch('/analyze/upload', { method: 'POST', body });
  document.getElementById('analyzer-status').textContent = 'Archivo WAV procesado.';
});

// === REPRODUCTOR ===
let playerWs = null;
let playerAudioCtx = null;
let playerNextStartTime = 0;

document.getElementById('atm-upload-player').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const body = await file.arrayBuffer();
  playerWs = new WebSocket(`ws://${location.host}/ws/player`);
  playerWs.binaryType = 'arraybuffer';
  playerWs.onmessage = (e) => {
    const frame = JSON.parse(e.data);
    updateChart(playerTimeChart, frame.time_domain);
    updateChart(playerFreqChart, frame.fft);
    if (frame.pcm && playerAudioCtx) {
      const pcmData = new Float32Array(frame.pcm);
      const buffer = playerAudioCtx.createBuffer(1, pcmData.length, 44100);
      buffer.copyToChannel(pcmData, 0);
      const source = playerAudioCtx.createBufferSource();
      source.buffer = buffer;
      source.connect(playerAudioCtx.destination);
      const startAt = Math.max(playerAudioCtx.currentTime, playerNextStartTime);
      source.start(startAt);
      playerNextStartTime = startAt + buffer.duration;
    }
  };
  playerWs.onopen = async () => {
    await fetch('/player/load', { method: 'POST', body });
    document.getElementById('player-status').textContent = 'Archivo cargado.';
    document.getElementById('btn-play').disabled = false;
  };
});

document.getElementById('btn-play').addEventListener('click', async () => {
  playerAudioCtx = new AudioContext({ sampleRate: 44100 });
  playerNextStartTime = 0;
  await fetch('/player/play', { method: 'POST' });
  document.getElementById('player-status').textContent = 'Reproduciendo...';
  document.getElementById('btn-play').disabled = true;
  document.getElementById('btn-pause').disabled = false;
  document.getElementById('btn-player-stop').disabled = false;
});

document.getElementById('btn-pause').addEventListener('click', async () => {
  await fetch('/player/pause', { method: 'POST' });
  document.getElementById('player-status').textContent = 'Pausado.';
  document.getElementById('btn-pause').disabled = true;
  document.getElementById('btn-resume').disabled = false;
});

document.getElementById('btn-resume').addEventListener('click', async () => {
  await fetch('/player/resume', { method: 'POST' });
  document.getElementById('player-status').textContent = 'Reproduciendo...';
  document.getElementById('btn-resume').disabled = true;
  document.getElementById('btn-pause').disabled = false;
});

document.getElementById('btn-player-stop').addEventListener('click', async () => {
  await fetch('/player/stop', { method: 'POST' });
  if (playerAudioCtx) { playerAudioCtx.close(); playerAudioCtx = null; }
  document.getElementById('player-status').textContent = 'Detenido.';
  document.getElementById('btn-play').disabled = false;
  document.getElementById('btn-pause').disabled = true;
  document.getElementById('btn-resume').disabled = true;
});

// === COMPARADOR ===
let compWs = null;
let compMicStream = null;
let compAudioCtx = null;
let matchTimestamp = 0.0;

document.getElementById('atm-upload-comp').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const body = await file.arrayBuffer();
  await fetch('/comparator/load', { method: 'POST', body });
  document.getElementById('comp-status').textContent = 'Referencia cargada.';
  document.getElementById('btn-comp-start').disabled = false;
});

document.getElementById('btn-comp-stop').addEventListener('click', () => {
  stopCompMic();
  if (compWs) { compWs.close(); compWs = null; }
  document.getElementById('comp-status').textContent = 'Detenido.';
  document.getElementById('btn-comp-start').disabled = false;
  document.getElementById('btn-comp-stop').disabled = true;
});

document.getElementById('btn-comp-start').addEventListener('click', async () => {
  compWs = new WebSocket(`ws://${location.host}/ws/comparator`);
  compWs.binaryType = 'arraybuffer';
  compWs.onmessage = (e) => {
    const result = JSON.parse(e.data);
    if (result.status === 'reference') {
      updateChart(compRefChart, result.fft);
    } else if (result.status === 'frame') {
      updateChart(compInputChart, result.fft);
    } else if (result.status === 'done') {
      matchTimestamp = result.timestamp;
      document.getElementById('confidence-value').textContent = result.confidence.toFixed(1);
      document.getElementById('confidence-display').style.display = 'flex';
      document.getElementById('comp-status').textContent =
        `Coincidencia encontrada en ${result.timestamp.toFixed(2)}s`;
      document.getElementById('btn-comp-stop').disabled = true;
      document.getElementById('btn-comp-start').disabled = false;
      stopCompMic();
    }
  };
  compWs.onopen = async () => {
    await fetch('/comparator/start', { method: 'POST' });
    compMicStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    compAudioCtx = new AudioContext({ sampleRate: 44100 });
    const source = compAudioCtx.createMediaStreamSource(compMicStream);
    await compAudioCtx.audioWorklet.addModule('/mic-processor.js');
    const processor = new AudioWorkletNode(compAudioCtx, 'mic-processor');
    source.connect(processor);
    processor.port.onmessage = (e) => {
      if (compWs && compWs.readyState === WebSocket.OPEN) compWs.send(e.data.buffer);
    };
    document.getElementById('comp-status').textContent = 'Escuchando...';
    document.getElementById('btn-comp-start').disabled = true;
    document.getElementById('btn-comp-stop').disabled = false;
  };
});

function stopCompMic() {
  if (compMicStream) { compMicStream.getTracks().forEach(t => t.stop()); compMicStream = null; }
  if (compAudioCtx) { compAudioCtx.close(); compAudioCtx = null; }
}

document.getElementById('btn-play-from-match').addEventListener('click', async () => {
  await fetch('/player/seek', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ timestamp: matchTimestamp })
  });
  await fetch('/comparator/play-from-match', { method: 'POST' });
});
