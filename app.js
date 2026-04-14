// --- Elements ---
const trackRows = document.querySelectorAll('.track-row');
const btnPlayPause = document.getElementById('btn-play-pause');
const btnNext = document.getElementById('btn-next');
const btnPrev = document.getElementById('btn-prev');
const progressBar = document.getElementById('progress-bar');
const progressContainer = document.getElementById('progress-container');
const timeCurrent = document.getElementById('time-current');
const timeTotal = document.getElementById('time-total');
const npCover = document.getElementById('np-cover');
const npTitle = document.getElementById('np-title');
const npArtist = document.getElementById('np-artist');

const mainContent = document.querySelector('.main-content');
const playlistHeader = document.querySelector('.playlist-header');
const glowText = document.querySelector('.glow-text');

const domFreqValue = document.getElementById('dom-freq');
const canvas = document.getElementById('visualizer-canvas');
const ctx = canvas.getContext('2d');

let tracks = [];
trackRows.forEach(row => {
    tracks.push({
        id: row.getAttribute('data-id'),
        url: row.getAttribute('data-url'),
        title: row.getAttribute('data-title'),
        artist: row.getAttribute('data-artist'),
        rowEl: row
    });
});

let currentTrackIndex = 0;
let isPlaying = false;

// --- Audio Variables ---
let audioCtx;
let analyser;
let currentAudioElement = new Audio();
let animationId;
let dataArray;
let bufferLength;
let baseHue = 140; // Spotify green hue roughly

function initAudio() {
    if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256; 
        bufferLength = analyser.frequencyBinCount;
        dataArray = new Uint8Array(bufferLength);
        
        const sourceNode = audioCtx.createMediaElementSource(currentAudioElement);
        sourceNode.connect(analyser);
        analyser.connect(audioCtx.destination);
    }
    if (audioCtx.state === 'suspended') {
        audioCtx.resume();
    }
}

function resizeCanvas() {
    canvas.width = canvas.parentElement.clientWidth;
    canvas.height = canvas.parentElement.clientHeight;
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas(); // initial

// Update UI to match current track
function loadTrack(index) {
    if (index < 0) index = tracks.length - 1;
    if (index >= tracks.length) index = 0;
    
    currentTrackIndex = index;
    const track = tracks[currentTrackIndex];
    
    currentAudioElement.src = track.url;
    currentAudioElement.load();
    
    // UI Update
    npTitle.textContent = track.title;
    npArtist.textContent = track.artist;
    
    trackRows.forEach(r => {
        r.classList.remove('active');
        r.querySelector('.play-icon').classList.remove('fa-pause');
        r.querySelector('.play-icon').classList.add('fa-play');
    });
    
    track.rowEl.classList.add('active');
    
    // Slight theme color variation per track
    baseHue = 120 + (index * 40); 
    const themeColor = `hsl(${baseHue}, 70%, 50%)`;
    
    // Update gradient header slowly
    mainContent.style.background = `linear-gradient(180deg, hsl(${baseHue}, 20%, 30%) 0%, var(--bg-main) 300px)`;
    glowText.style.color = themeColor;
    npCover.style.background = themeColor;
    document.querySelector('.freq-display').style.color = themeColor;
}

function playTrack() {
    initAudio();
    currentAudioElement.play().then(() => {
        isPlaying = true;
        btnPlayPause.innerHTML = '<i class="fa-solid fa-circle-pause"></i>';
        const icon = tracks[currentTrackIndex].rowEl.querySelector('.play-icon');
        icon.classList.remove('fa-play');
        icon.classList.add('fa-pause');
        if (!animationId) drawVisualizer();
    }).catch(e => console.error("Playback error:", e));
}

function pauseTrack() {
    currentAudioElement.pause();
    isPlaying = false;
    btnPlayPause.innerHTML = '<i class="fa-solid fa-circle-play"></i>';
    const icon = tracks[currentTrackIndex].rowEl.querySelector('.play-icon');
    icon.classList.remove('fa-pause');
    icon.classList.add('fa-play');
}

btnPlayPause.addEventListener('click', () => {
    if(!currentAudioElement.src || currentAudioElement.src.endsWith('undefined')) {
        loadTrack(0);
    }
    if (isPlaying) {
        pauseTrack();
    } else {
        playTrack();
    }
});

btnNext.addEventListener('click', () => {
    loadTrack(currentTrackIndex + 1);
    playTrack();
});

btnPrev.addEventListener('click', () => {
    if(currentAudioElement.currentTime > 3) {
        currentAudioElement.currentTime = 0;
    } else {
        loadTrack(currentTrackIndex - 1);
        playTrack();
    }
});

// Row clicking
trackRows.forEach((row, index) => {
    row.addEventListener('click', () => {
        if (currentTrackIndex === index) {
            isPlaying ? pauseTrack() : playTrack();
        } else {
            loadTrack(index);
            playTrack();
        }
    });
});

currentAudioElement.addEventListener('ended', () => {
    loadTrack(currentTrackIndex + 1);
    playTrack();
});

// --- Progress Bar & Duration ---
function formatTime(secs) {
    if(isNaN(secs)) return "0:00";
    let minutes = Math.floor(secs / 60) || 0;
    let seconds = Math.floor(secs - minutes * 60) || 0;
    return minutes + ":" + (seconds < 10 ? '0' : '') + seconds;
}

currentAudioElement.addEventListener('timeupdate', () => {
    const cur = currentAudioElement.currentTime;
    const tot = currentAudioElement.duration;
    
    timeCurrent.textContent = formatTime(cur);
    timeTotal.textContent = formatTime(tot);
    
    if (tot) {
        const pct = (cur / tot) * 100;
        progressBar.style.width = pct + '%';
    }
});

currentAudioElement.addEventListener('loadedmetadata', () => {
    timeTotal.textContent = formatTime(currentAudioElement.duration);
});

progressContainer.addEventListener('click', (e) => {
    const rect = progressContainer.getBoundingClientRect();
    const percent = (e.clientX - rect.left) / rect.width;
    currentAudioElement.currentTime = percent * currentAudioElement.duration;
});

// --- Web Audio Visualization Loop ---
function drawVisualizer() {
    animationId = requestAnimationFrame(drawVisualizer);
    
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!analyser) return;
    
    analyser.getByteFrequencyData(dataArray);
    
    let maxVal = -1;
    let maxIndex = -1;
    let sumLowEnergy = 0;
    const bassBins = Math.floor(bufferLength * 0.1); 
    
    const drawBins = 40; 
    const step = Math.floor(bufferLength / drawBins);
    
    const barWidth = (canvas.width / drawBins) - 1;
    let x = 0;
    
    for (let i = 0; i < drawBins; i++) {
        let sum = 0;
        for(let j = 0; j < step; j++){
            const index = i*step + j;
            if(index < bufferLength) {
                const val = dataArray[index];
                sum += val;
                if (val > maxVal) { maxVal = val; maxIndex = index;}
                if (index < bassBins) sumLowEnergy += val;
            }
        }
        let avgVal = sum / step;
        const barHeight = (avgVal / 255) * canvas.height;
        
        ctx.fillStyle = `hsl(${baseHue}, 70%, 50%)`;
        ctx.globalAlpha = 0.5 + (avgVal/255)*0.5;
        
        const y = canvas.height - barHeight;
        ctx.beginPath();
        if(ctx.roundRect) {
             ctx.roundRect(x, y, barWidth, barHeight, [2, 2, 0, 0]);
        } else {
             ctx.rect(x, y, barWidth, barHeight);
        }
        ctx.fill();
        x += barWidth + 1;
    }
    ctx.globalAlpha = 1.0;
    
    if (maxVal > 0 && isPlaying) {
        const domFreq = Math.round(maxIndex * audioCtx.sampleRate / analyser.fftSize);
        domFreqValue.textContent = domFreq;
    } else {
        domFreqValue.textContent = 0;
    }
    
    const avgLowEnergy = sumLowEnergy / bassBins;
    if (avgLowEnergy > 200) { 
        if(!npCover.classList.contains('beat-pulse')) {
            npCover.classList.add('beat-pulse');
            setTimeout(() => npCover.classList.remove('beat-pulse'), 150);
        }
    }
}

// Initialize without auto-playing
loadTrack(0);
