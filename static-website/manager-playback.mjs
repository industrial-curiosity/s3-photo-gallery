import { formatDuration } from "./manager-duration.mjs";
import { icon } from "./manager-icons.mjs";

const idleDelayMs = 3000;
const clickDurationMs = 300;
const clickRadiusPx = 5;

export function videoGesture(press, event) {
    const distance = Math.hypot(
        event.clientX - press.clientX,
        event.clientY - press.clientY,
    );
    if (distance > clickRadiusPx) return "drag";
    return event.timeStamp - press.timeStamp <= clickDurationMs
        ? "click"
        : "hold";
}

export function togglePlayback(video) {
    if (video.paused || video.ended) {
        video.play().catch(() => {
            // A denied request leaves Play available for the next user gesture.
        });
    } else video.pause();
}

// Native controls rotate with the video. Keep their edge available at 1×,
// including on short stages where a full strip would cover the center.
export function overNativeControls(event, box, rotation) {
    const strip = 56;
    const horizontal = Math.min(strip, box.width / 3);
    const vertical = Math.min(strip, box.height / 3);
    switch (rotation) {
        case 90:
            return event.clientX - box.left <= horizontal;
        case 180:
            return event.clientY - box.top <= vertical;
        case 270:
            return box.right - event.clientX <= horizontal;
        default:
            return box.bottom - event.clientY <= vertical;
    }
}

export function zoomPlayback(video) {
    const bar = document.createElement("div");
    bar.className = "mg-playback";
    bar.setAttribute("role", "group");
    bar.setAttribute("aria-label", "Video playback");
    bar.innerHTML = `
        <button type="button"></button>
        <span></span>
        <input type="range" aria-label="Seek" min="0" step="0.1">
        <button type="button"></button>
        <input type="range" aria-label="Volume" min="0" max="1" step="0.01">`;
    const [play, mute] = bar.querySelectorAll("button");
    const [seek, volume] = bar.querySelectorAll("input");
    const time = bar.querySelector("span");
    const events = new AbortController();
    const { signal } = events;
    let timer;
    function reveal() {
        clearTimeout(timer);
        bar.classList.remove("mg-idle");
        if (!video.paused && !video.ended)
            timer = setTimeout(() => bar.classList.add("mg-idle"), idleDelayMs);
    }
    function playback() {
        icon(play, video.ended ? "Replay" : video.paused ? "Play" : "Pause");
        reveal();
    }
    function sound() {
        icon(mute, video.muted ? "Unmute" : "Mute");
        volume.value = video.volume;
    }
    function timeline() {
        const duration = video.duration;
        const available = Number.isFinite(duration) && duration > 0;
        seek.disabled = !available || !video.seekable.length;
        seek.max = available ? duration : 0;
        seek.value = video.currentTime;
        const elapsed = formatDuration(video.currentTime) || "0:00";
        const total = available ? formatDuration(duration) : "–:–";
        time.textContent = elapsed + " / " + total;
        seek.setAttribute("aria-valuetext", elapsed + " of " + total);
    }

    play.onclick = () => togglePlayback(video);
    mute.onclick = () => {
        video.muted = !video.muted;
    };
    volume.oninput = () => {
        const requested = volume.valueAsNumber;
        video.volume = requested;
        // Some devices reserve volume changes for the system buttons.
        if (Math.abs(video.volume - requested) > 0.005) {
            volume.disabled = true;
            volume.title = "Use device volume controls";
        } else if (requested > 0) video.muted = false;
        sound();
    };
    seek.oninput = () => {
        if (video.seekable.length) video.currentTime = seek.valueAsNumber;
    };
    for (const name of ["play", "pause", "ended"])
        video.addEventListener(name, playback, { signal });
    for (const name of [
        "durationchange",
        "timeupdate",
        "progress",
        "canplay",
        "seeked",
    ])
        video.addEventListener(name, timeline, { signal });
    video.addEventListener("volumechange", sound, { signal });
    for (const name of ["pointermove", "pointerdown", "pointerup", "wheel"])
        video.parentElement.addEventListener(name, reveal, {
            signal,
            passive: true,
        });
    bar.addEventListener("focusin", reveal);
    bar.addEventListener("focusout", reveal);
    video.controls = false;
    video.after(bar);
    playback();
    sound();
    timeline();
    return () => {
        events.abort();
        const focused = bar.contains(document.activeElement);
        bar.remove();
        clearTimeout(timer);
        video.controls = true;
        if (focused && video.closest("dialog[open]"))
            video.focus({ preventScroll: true });
    };
}
