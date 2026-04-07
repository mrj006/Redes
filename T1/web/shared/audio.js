let audioContext;

export function getAudioContext() {
    if (!audioContext) {
        audioContext = new (window.AudioContext || window.webkitAudioContext)();
    }
    
    return audioContext;
}

export function getDecodedAudioBuffer(buffer) {
    return getAudioContext().decodeAudioData(buffer);
}

export function getAnalyserNode(fftSize = 2048) {
    let analyserNode = getAudioContext().createAnalyser();
    analyserNode.fftSize = fftSize;
    
    return analyserNode;
}

export function getRecordingSourceNode(stream) {
    let sourceNode = getAudioContext().createMediaStreamSource(stream);
    
    return sourceNode;
}

export function getBufferSourceNode(buffer) {
    let sourceNode = getAudioContext().createBufferSource();
    sourceNode.buffer = buffer;
    
    return sourceNode;
}

export function getPartialMonoAudioBuffer(originalBuffer, startTime) {
    const elapsedTime = getAudioContext().currentTime - startTime;
    const sampleRate = originalBuffer.sampleRate;
    const frameCount = Math.floor(elapsedTime * sampleRate);
    const originalData = originalBuffer.getChannelData(0);
    const dataArray = originalData.subarray(0, frameCount);

    return createMonoAudioBuffer(1, dataArray, frameCount, sampleRate);
}

export function createMonoAudioBuffer(channels, dataArray, length, sampleRate) {
    let audioBuffer = getAudioContext().createBuffer(channels, length, sampleRate);
    audioBuffer.copyToChannel(dataArray, 0);
    return audioBuffer;
}