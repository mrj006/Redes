import { getAnalyserNode, getAudioContext, getBufferSourceNode, getDecodedAudioBuffer, getRecordingSourceNode, getPartialMonoAudioBuffer } from './shared/audio.js';
import { downloadFile, loadFile } from './shared/file.js';
import { analyserAnimation, cancelAnimation, drawGraphsEnd } from './shared/graphs.js';

let audioChunks = [];
let freqData = [];
let mediaRecorder;
let audioBuffer;
let sourceNode;
let analyserNode;
let fftSize = 2048;
let isRecording = false;
let isPlaying = false;
let isPaused = false;
let isStopped = true;
let recordingData = null;
let audioStartTime = 0;
let isManualStop = false;
let partialMonoBuffer = null;
let zoom = 1;

const timeCanvas = document.getElementById('timeCanvas');
const freqCanvas = document.getElementById('freqCanvas');
const recordBtn = document.getElementById('record');
const pauseBtn = document.getElementById('pause');
const playBtn = document.getElementById('play');
const stopBtn = document.getElementById('stop');
const saveBtn = document.getElementById('save');
const wavInput = document.getElementById('wavfile');
const exportBtn = document.getElementById('export');

// Media controls functionality

function setRecordingMode() {
	recordBtn.onclick = (async () => await startRecording());
	pauseBtn.onclick = pauseRecording;
	playBtn.onclick = resumeRecording;
	stopBtn.onclick = stopRecording;
	saveBtn.onclick = saveRecording;

	isRecording = false;
	isPaused = false;
	isStopped = true;

	recordBtn.disabled = false;
	playBtn.disabled = true;
	pauseBtn.disabled = true;
	stopBtn.disabled = true;
	saveBtn.disabled = true;
}

function setPlaybackMode() {
	playBtn.onclick = playAudio;
	pauseBtn.onclick = pauseAudio;
	stopBtn.onclick = stopAudio;

	isPlaying = false;
	isPaused = false;
	isStopped = true;

	recordBtn.disabled = true;
	playBtn.disabled = true;
	pauseBtn.disabled = true;
	stopBtn.disabled = true;
	saveBtn.disabled = true;
}

// Recording functionality

async function startRecording() {
	if (isRecording) return;

	if (isPaused) {
		resumeRecording();
		return;
	}

	audioChunks = [];
	freqData = [];
	saveBtn.onclick = null;
	
	try {
		const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
		analyserNode = getAnalyserNode(fftSize);
		sourceNode = getRecordingSourceNode(stream);
		sourceNode.connect(analyserNode);

		mediaRecorder = new MediaRecorder(stream);
		mediaRecorder.ondataavailable = gatherData;
		mediaRecorder.onstop = (async () => await onStopRecording());

		mediaRecorder.start();
		isRecording = true;
		isStopped = false;

		recordBtn.disabled = true;
		pauseBtn.disabled = false;
		stopBtn.disabled = false;

		analyserAnimation(analyserNode, freqData, timeCanvas, freqCanvas, zoom);
	} catch (err) {
		alert('Error accessing microphone: ' + err.message);
	}
}

function gatherData(e) {
	audioChunks.push(e.data);
}

function pauseRecording() {
	if (!(isRecording && !isPaused && !isStopped)) return;

	mediaRecorder.pause();
	isRecording = false;
	isPaused = true;

	pauseBtn.disabled = true;
	playBtn.disabled = false;

	cancelAnimation();
}

function resumeRecording() {
	if (!(isPaused && !isRecording && !isStopped)) return;
	
	mediaRecorder.resume();
	isRecording = true;
	isPaused = false;

	pauseBtn.disabled = false;
	playBtn.disabled = true;

	analyserAnimation(analyserNode, freqData, timeCanvas, freqCanvas, zoom);
}

function stopRecording() {
	if (!isRecording && !isPaused || isStopped) return;

	isRecording = false;
	isPaused = false;
	isStopped = true;
	
	recordBtn.disabled = false;
	pauseBtn.disabled = true;
	playBtn.disabled = true;
	stopBtn.disabled = true;
	
	try {
		mediaRecorder.stop();
		saveBtn.disabled = false;
	} catch (error) {
		alert('Error stopping recording: ' + error.message);
	}

	cancelAnimation();
}

async function onStopRecording() {
	recordingData = new Blob(audioChunks, { type: 'audio/mp4; codecs=mp4a.40.2' });
	saveBtn.onclick = saveRecording;

	let arrayBuffer = await recordingData.arrayBuffer();
	await processBuffer(arrayBuffer);
}

function saveRecording() {
	stopRecording();
	
	if (!recordingData) {
		alert('No audio to save.');
		return;
	}
	
	downloadFile(recordingData, 'capture.m4a');
}

// Playback functionality

function playAudio() {
	try {
		if (!audioBuffer) {
			throw new Error('No audio to play. Record or upload audio first.');
		}
	
		if (isPlaying) return;
	
		if (isPaused) {
			resumeAudio();
			return;
		}
	
		freqData = [];
		isManualStop = false;
		partialMonoBuffer = null;
	
		sourceNode = getBufferSourceNode(audioBuffer);
		analyserNode = getAnalyserNode(fftSize);
		sourceNode.connect(analyserNode);
		analyserNode.connect(getAudioContext().destination);
		sourceNode.onended = stopPlayback;
		audioStartTime = getAudioContext().currentTime;
		sourceNode.start();
		
		isPlaying = true;
		isStopped = false;
	
		recordBtn.disabled = true;
		playBtn.disabled = true;
		pauseBtn.disabled = false;
		stopBtn.disabled = false;
	
		analyserAnimation(analyserNode, freqData, timeCanvas, freqCanvas, zoom);
	} catch (error) {
		alert('Error playing audio: ' + error.message);
	}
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
	analyserAnimation(analyserNode, freqData, timeCanvas, freqCanvas, zoom);
}

function stopAudio() {
	if (isStopped || !isPlaying && !isPaused) return;
	
	isManualStop = true;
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

	let bufferToDraw;

	if (isManualStop) {
		try {
			createPartialAudioBuffer();
			bufferToDraw = partialMonoBuffer;
		} catch (error) {
			alert('Error creating partial audio buffer: ' + error.message);
			bufferToDraw = new Float32Array(0);
		}
	} else {
		bufferToDraw = audioBuffer;
	}

	finalGraphs(bufferToDraw);
}

function createPartialAudioBuffer() {
	if (!(audioBuffer && audioStartTime && freqData && freqData.length)) {
		throw new Error('Cannot extract partial audio buffer. Missing data.');
	}

	partialMonoBuffer = getPartialMonoAudioBuffer(audioBuffer, audioStartTime);
}

// Shared functionality

function finalGraphs(bufferToDraw) {
	drawGraphsEnd(bufferToDraw.getChannelData(0), fftSize / 2, timeCanvas, freqCanvas, zoom);
}

async function processBuffer(arrayBuffer) {
	if (!isManualStop) {
		audioBuffer = await getDecodedAudioBuffer(arrayBuffer);
		finalGraphs(audioBuffer);
	} else {
		if (!partialMonoBuffer) {
			throw new Error('No partial audio buffer available. Try playing the file again.');
		}
		
		finalGraphs(partialMonoBuffer);
	}
}

// File management functionality

function exportATM() {
	try {
		if (!audioBuffer) {
			throw new Error('No audio to export. Record or upload audio first.');
		}
	
		if (!freqData.length) {
			throw new Error('No frequency data to export. Record or upload audio first.');
		}
	
		const raw = partialMonoBuffer ? partialMonoBuffer.getChannelData(0) : audioBuffer.getChannelData(0);
		const atm = {
			audio: Array.from(raw),
			freq: freqData,
			sampleRate: audioBuffer.sampleRate
		};
	
		const blob = new Blob([JSON.stringify(atm)], { type: 'application/json' });
		downloadFile(blob, 'capture.atm');
	} catch (error) {
		alert('Error exporting ATM: ' + error.message);
	}
}

async function onWAVLoad(ev) {
	setPlaybackMode();
	await processBuffer(ev.target.result);
	playBtn.disabled = false;
}

function main() {
	setRecordingMode();
	exportBtn.onclick = exportATM;
	wavInput.onchange = (e) => loadFile(e, onWAVLoad);
	wavInput.value = null;

	//Change canvas size if coming from comparator
	document.documentElement.style.setProperty('--canvas-base-size', '90vw');
}

main();
