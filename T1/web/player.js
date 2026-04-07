import { createMonoAudioBuffer, getAudioContext, getAnalyserNode, getBufferSourceNode } from './shared/audio.js';
import { loadATMFile } from './shared/file.js';
import { playerAnimation, cancelAnimation, drawGraphsEnd, zoomIn, zoomOut } from './shared/graphs.js';

let audioBuffer;
let sourceNode;
let analyserNode;
let fftSize = 2048;
let isPlaying = false;
let isPaused = false;
let isStopped = true;
let atmData = null;
let zoom = 1;

const timeCanvas = document.getElementById('timeCanvas');
const freqCanvas = document.getElementById('freqCanvas');
const playBtn = document.getElementById('play');
const pauseBtn = document.getElementById('pause');
const stopBtn = document.getElementById('stop');
const atmInput = document.getElementById('atmfile');
const zoomInBtn = document.getElementById('zoom-in');
const zoomOutBtn = document.getElementById('zoom-out');

async function playAudio() {
	if (!audioBuffer) return;
	
	if (isPlaying) return;

	if (isPaused) {
		resumeAudio();
		return;
	}
	
	sourceNode = getBufferSourceNode(audioBuffer);
	analyserNode = getAnalyserNode(fftSize);
	sourceNode.connect(analyserNode);
	analyserNode.connect(getAudioContext().destination);
	sourceNode.onended = stopPlayback;
	sourceNode.start();
	
	isPlaying = true;
	isStopped = false;

	playBtn.disabled = true;
	pauseBtn.disabled = false;
	stopBtn.disabled = false;

	playerAnimation(analyserNode, timeCanvas, freqCanvas, zoom);
}

function pauseAudio() {
	if (!(isPlaying && !isPaused && !isStopped)) return;

	isPlaying = false;
	isPaused = true;

	playBtn.disabled = false;
	pauseBtn.disabled = true;

	getAudioContext().suspend();
	cancelAnimation();
}

function resumeAudio() {
	if (!(!isPlaying && isPaused && !isStopped)) return;

	isPlaying = true;
	isPaused = false;

	playBtn.disabled = true;
	pauseBtn.disabled = false;

	getAudioContext().resume();
	playerAnimation(analyserNode, timeCanvas, freqCanvas, zoom);
}

function stopAudio() {
	if (isStopped || !isPlaying && !isPaused) return;
	
	sourceNode.stop();
}

function stopPlayback() {
	isPlaying = false;
	isPaused = false;
	isStopped = true;

	playBtn.disabled = false;
	pauseBtn.disabled = true;
	stopBtn.disabled = true;

	cancelAnimation();
	finalGraphs(audioBuffer);
}

function onATMLoad(jsonData) {
	atmData = jsonData;
	audioBuffer = createMonoAudioBuffer(1, new Float32Array(atmData.audio), atmData.audio.length, atmData.sampleRate);
	finalGraphs(audioBuffer);
	playBtn.disabled = false;
}

function onATMInputChange(e) {
	try {
		loadATMFile(e, onATMLoad);
	} catch (error) {
		alert('Error loading ATM file: ' + error.message);
	}
}

function finalGraphs(bufferToDraw) {
	drawGraphsEnd(bufferToDraw.getChannelData(0), fftSize / 2, timeCanvas, freqCanvas, zoom);
}

function main() {
	playBtn.onclick = playAudio;
	pauseBtn.onclick = pauseAudio;
	stopBtn.onclick = stopAudio;
	atmInput.onchange = onATMInputChange;
	zoomInBtn.onclick = () => {zoom = zoomIn(atmData, timeCanvas, freqCanvas, zoom)};
	zoomOutBtn.onclick = () => {zoom = zoomOut(atmData, timeCanvas, freqCanvas, zoom)};

	//Change canvas size if coming from comparator
	document.documentElement.style.setProperty('--canvas-base-size', '90vw');
}

main();
