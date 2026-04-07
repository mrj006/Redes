let animationId;

export function analyserAnimation(analyserNode, freqData, timeCanvas, freqCanvas, zoom) {
	animation(analyserNode, freqData, timeCanvas, freqCanvas, zoom);
	animationId = requestAnimationFrame(() => analyserAnimation(analyserNode, freqData, timeCanvas, freqCanvas, zoom));
}

export function playerAnimation(analyserNode, timeCanvas, freqCanvas, zoom) {
	animation(analyserNode, null, timeCanvas, freqCanvas, zoom);
	animationId = requestAnimationFrame(() => playerAnimation(analyserNode, timeCanvas, freqCanvas, zoom));
}

function animation(analyserNode, freqData, timeCanvas, freqCanvas, zoom) {
	if (!analyserNode) return;

	const bufferLength = analyserNode.fftSize;
	const timeArray = new Float32Array(bufferLength);
	analyserNode.getFloatTimeDomainData(timeArray);

	const freqArray = new Uint8Array(analyserNode.frequencyBinCount);
	analyserNode.getByteFrequencyData(freqArray);
	
	if (freqData) {
		freqData.push([...freqArray]);
	}
	
	drawGraphs({ audio: timeArray, freq: freqArray }, timeCanvas, freqCanvas, zoom);
}

export function cancelAnimation() {
	if (!animationId) return;
	
	cancelAnimationFrame(animationId);
	animationId = null;
}

function drawDomain(canvas, data, strokeStyle, stepMin, stepMax, zoom) {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    const ctx = canvas.getContext('2d');
	
    ctx.setTransform(dpr/dpr, 0, 0, dpr/dpr, 0, 0);
	
    ctx.clearRect(0, 0, canvas.width, canvas.height);

	// Compute visible range
	const len = Math.floor(data.length / zoom);
	let min = stepMin, max = stepMax;
	for (let i = 0; i < len; i++) {
		if (data[i] < min) min = data[i];
		if (data[i] > max) max = data[i];
	}

	// Draw axes
	ctx.strokeStyle = '#888';
	ctx.beginPath();
	ctx.moveTo(40, 0);
	ctx.lineTo(40, canvas.height); // Y axis
	// ctx.lineTo(canvas.width, canvas.height - 20); // X axis
	ctx.stroke();

	// Y axis labels (5 steps, smaller font)
	ctx.fillStyle = '#333';
	ctx.font = '10px monospace';
	const steps = 5;
	for (let s = 0; s < steps; s++) {
		const frac = s / (steps - 1);
		const value = max - frac * (max - min);
		const y = 10 + frac * (canvas.height - 15);
		ctx.fillText(value.toFixed(2), 5, y);
	}

	// X axis label
	ctx.font = '10px monospace';
	// Draw waveform
	ctx.beginPath();
	for (let i = 0; i < len; i++) {
		const x = 40 + (i / len) * (canvas.width - 50);
		const y = ((1 - (data[i] - min) / (max - min || 1)) * (canvas.height));
		if (i === 0) ctx.moveTo(x, y);
		else ctx.lineTo(x, y);
	}
	ctx.strokeStyle = strokeStyle;
	ctx.stroke();
}

function drawTimeDomain(data, timeCanvas, zoom) {
	drawDomain(timeCanvas, data, '#0074d9', Infinity, -Infinity, zoom);
}

function drawFreqDomain(data, freqCanvas, zoom) {
	drawDomain(freqCanvas, data, '#ff4136', 0, 0, zoom);
}

function drawGraphs(atmData, timeCanvas, freqCanvas, zoom) {
	if (atmData) {
		drawTimeDomain(atmData.audio, timeCanvas, zoom);
		drawFreqDomain(atmData.freq, freqCanvas, zoom);
	}
}

export function clearGraphs(timeCanvas, freqCanvas) {
	drawGraphsEnd(new Float32Array(0), 0, timeCanvas, freqCanvas, 1);
}

export function drawGraphsEnd(timeData, freqLength, timeCanvas, freqCanvas, zoom) {
	if (timeData) {
		drawTimeDomain(timeData, timeCanvas, zoom);
		drawFreqDomain(new Uint8Array(freqLength), freqCanvas, zoom);
	}
}

export function zoomIn(atmData, timeCanvas, freqCanvas, zoom) {
	zoom = Math.min(zoom * 2, 16);
	drawGraphs(atmData, timeCanvas, freqCanvas, zoom);
	return zoom;
}

export function zoomOut(atmData, timeCanvas, freqCanvas, zoom) {
	zoom = Math.max(zoom / 2, 1);
	drawGraphs(atmData, timeCanvas, freqCanvas, zoom);
	return zoom;
}

