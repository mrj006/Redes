export function downloadFile(blob, filename) {
	const url = URL.createObjectURL(blob);
	const a = document.createElement('a');
	a.href = url;
	a.download = filename;
	document.body.appendChild(a);
	a.click();
	document.body.removeChild(a);
	URL.revokeObjectURL(url);
}

export function loadFile(e, callback, isBuffer = true) {
	const file = e.target.files[0];
	
	if (!file) return;
	
	const reader = new FileReader();
	
    if (isBuffer) {
        reader.onload = (async (ev) => await callback(ev));
		reader.readAsArrayBuffer(file);
	} else {
		reader.onload = ev => atmToJSON(ev, callback);
		reader.readAsText(file);
	}
}

function atmToJSON(file, callback) {
    let atmData = JSON.parse(file.target.result);

    if (!atmData.audio || !atmData.freq || !atmData.sampleRate) {
        throw new Error('File is missing required fields');
    }

    callback(atmData);
}

export function loadATMFile(e, callback) {
    loadFile(e, callback, false);
    
}
