import { createMonoAudioBuffer, getAudioContext, getAnalyserNode, getBufferSourceNode, getDecodedAudioBuffer, getRecordingSourceNode } from './shared/audio.js';
import { loadATMFile } from './shared/file.js';
import { analyserAnimation, cancelAnimation, drawGraphsEnd } from './shared/graphs.js';

let mediaRecorder;
let audioChunks = [];
let freqData = [];
let audioBuffer;
let recordedBuffer;
let sourceNode;
let analyserNode;
let fftSize = 2048;
let isRecording = false;
let atmData = null;
let zoom = 1;

const refTimeCanvas = document.getElementById('refTimeCanvas');
const refFreqCanvas = document.getElementById('refFreqCanvas');
const recTimeCanvas = document.getElementById('recTimeCanvas');
const recFreqCanvas = document.getElementById('recFreqCanvas');
const recordBtn = document.getElementById('record');
const stopBtn = document.getElementById('stop');
const atmInput = document.getElementById('atmfile');
const matchInfo = document.getElementById('match-info');
const confidenceInfo = document.getElementById('confidence');

async function startRecording() {
	if (isRecording) return;

	audioChunks = [];
	freqData = [];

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
		stopBtn.disabled = false;

		analyserAnimation(analyserNode, freqData, recTimeCanvas, recFreqCanvas, zoom);
	} catch (err) {
		alert('Error accessing microphone: ' + err.message);
	}
}

function gatherData(e) {
	audioChunks.push(e.data);
}

function stopRecording() {
	if (!isRecording) return;

	mediaRecorder.stop();
	isRecording = false;
	isStopped = true;

	recordBtn.disabled = false;
	stopBtn.disabled = true;

	cancelAnimation();
}

async function onStopRecording() {
	const blob = new Blob(audioChunks, { type: 'audio/mp4; codecs=mp4a.40.2' });

	let arrayBuffer = await blob.arrayBuffer();
	recordedBuffer = await getDecodedAudioBuffer(arrayBuffer);
	finalGraphs(recordedBuffer, recTimeCanvas, recFreqCanvas);

	if (atmData) {
		try {
			comparePhrases();
		} catch (error) {
			alert('Error comparing phrases: ' + error.message);
		}
	}
}

function finalGraphs(buffer, timeCanvas, freqCanvas) {
	drawGraphsEnd(buffer.getChannelData(0), fftSize / 2, timeCanvas, freqCanvas, zoom);
}

function onATMLoad(jsonData) {
	atmData = jsonData;
	audioBuffer = createMonoAudioBuffer(1, new Float32Array(atmData.audio), atmData.audio.length, atmData.sampleRate);
	finalGraphs(audioBuffer, refTimeCanvas, refFreqCanvas);

	if (recordedBuffer) {
		try {
			comparePhrases();
		} catch (error) {
			alert('Error comparing phrases: ' + error.message);
		}
	}
}

function onATMInputChange(e) {
	try {
		loadATMFile(e, onATMLoad);
	} catch (error) {
		alert('Error loading ATM file: ' + error.message);
	}
}

function comparePhrases() {
	if (!(atmData && freqData.length > 0)) {
		throw new Error('Missing frequency data for comparison');
	}

	const refFreq = atmData.freq;
	const recFreq = trimFreqData(freqData);

	if (!(refFreq.length > 0 && recFreq)) {
		throw new Error('Missing frequency data for comparison');
	}

	let maxScore = -1;
	let bestIndex = -1;
	const harmonicsWeight = 0.85; // Heavily weight harmonic similarity, as noise can throw off energy correlation
	const energyWeight = 0.15;

	// Get reference score for normalization
	const referenceScore = getReferenceScore(recFreq);

	// Sliding-Window comparison
	for (let i = 0; i <= refFreq.length - recFreq.length; i++) {
		let score = 0;

		for (let j = 0; j < recFreq.length; j++) {
			const recFrame = recFreq[j];
			const refFrame = refFreq[i + j];

			let harmonicScore = getCosineSimilarity(recFrame, refFrame) * harmonicsWeight;
			let energyScore = getEnergyCorrelation(recFrame, refFrame) * energyWeight;
			score += harmonicScore + energyScore;
		}
		
		if (score > maxScore) {
			maxScore = score;
			bestIndex = i;
			console.log("Index", bestIndex);
			
		}
	}

	if (bestIndex !== -1) {
		const confidence = maxScore / referenceScore * 100;
		const startTime = bestIndex * fftSize / atmData.sampleRate;
		
		matchInfo.textContent = 'Comparison complete. Phrase starts at ' + startTime.toFixed(2) + ' seconds in the reference audio.';
		confidenceInfo.textContent = 'Confidence: ' + confidence.toFixed(1) + '%';
		playAudio(startTime);
	} else {
		throw new Error('No match found in reference audio');
	}
}

// Harmonic similarity
function getCosineSimilarity(arrA, arrB) {
	if (arrA.length !== arrB.length) {
		throw new Error('Arrays must be of the same length for cosine similarity');
	}

	let dot = 0, magA = 0, magB = 0;

	for (let i = 0; i < arrA.length; i++) {
		dot += arrA[i] * arrB[i];
		magA += arrA[i] * arrA[i];
		magB += arrB[i] * arrB[i];
	}

	return magA && magB ? dot / (Math.sqrt(magA) * Math.sqrt(magB)) : 0;
}

// Energy correlation
function getEnergyCorrelation(arrA, arrB) {
	if (arrA.length !== arrB.length) {
		throw new Error('Arrays must be of the same length for energy correlation');
	}

	let energyA = 0, energyB = 0;

	for (let i = 0; i < arrA.length; i++) {
		energyA += arrA[i];
		energyB += arrB[i];
	}

	return 1 - (Math.abs(energyA - energyB) / (energyA + energyB + 1e-6)); // Avoid div by zero
}

// Perfect match score for normalization, comparing an input to itself
function getReferenceScore(freqArray) {
	let score = 0;

	for (let i = 0; i < freqArray.length; i++) {
		const frame = freqArray[i];
		const harmonicScore = getCosineSimilarity(frame, frame) * 0.85; // Max harmonic score
		const energyScore = getEnergyCorrelation(frame, frame) * 0.15; // Max energy score
		score += harmonicScore + energyScore;
	}

	return score;
}

// Trims leading/trailing frames with low energy to improve comparison accuracy
function trimFreqData(freqArray, threshold = 0.01) {
	let startIndex = 0;
	let endIndex = freqArray.length;

	for (let i = 0; i < freqArray.length; i++) {
		const energy = freqArray[i].reduce((sum, val) => sum + val, 0);
		if (energy > threshold) {
			startIndex = i;
			break;
		}
	}

	for (let i = freqArray.length - 1; i >= 0; i--) {
		const energy = freqArray[i].reduce((sum, val) => sum + val, 0);
		if (energy > threshold) {
			endIndex = i + 1;
			break;
		}
	}

	let originalDuration = freqArray.length * fftSize / atmData.sampleRate;
	let trimmedDuration = (endIndex - startIndex) * fftSize / atmData.sampleRate;
	console.log("Original duration: ", originalDuration.toFixed(2), "s");
	console.log("Trimmed duration: ", trimmedDuration.toFixed(2), "s");
	return freqArray.slice(startIndex, endIndex);
}

function playAudio(startTime = 0) {
	if (!(audioBuffer && recordedBuffer)) return;

	sourceNode = getBufferSourceNode(audioBuffer);
	analyserNode = getAnalyserNode(fftSize);
	sourceNode.connect(analyserNode);
	analyserNode.connect(getAudioContext().destination);
	sourceNode.onended = stopPlayback;
	sourceNode.start(0, startTime);
}

function stopPlayback() {
	cancelAnimation();
	finalGraphs(audioBuffer, refTimeCanvas, refFreqCanvas);
}

function main() {
	recordBtn.onclick = startRecording;
	stopBtn.onclick = stopRecording;
	atmInput.onchange = onATMInputChange;

	//Change canvas size to fit both side-to-side
	document.documentElement.style.setProperty('--canvas-base-size', '45vw');
}

main();
