let html5QrCode;
let lastScannedCode = "";
let lastScannedTime = 0;
const COOLDOWN_MS = 2000;

let availableCameras = [];
let currentCameraId = null;

window.barcodeScanner = {
    start: async function (dotNetHelper, elementId) {
        if (html5QrCode) {
            await this.stop();
        }

        try {
            // Get all available cameras
const stream = await navigator.mediaDevices.getUserMedia({ video: true });
stream.getTracks().forEach(track => track.stop());

availableCameras = await Html5Qrcode.getCameras();
            if (!availableCameras || availableCameras.length === 0) {
                throw new Error("No cameras found");
            }

            console.log("Available cameras:", availableCameras);

            // Create camera selector
            let selector = document.getElementById("barcode-camera-selector");

            if (!selector) {
                selector = document.createElement("select");
                selector.id = "barcode-camera-selector";
                selector.style.width = "100%";
                selector.style.padding = "10px";
                selector.style.marginBottom = "10px";
                selector.style.fontSize = "16px";

                const scannerElement = document.getElementById(elementId);

                if (scannerElement && scannerElement.parentNode) {
                    scannerElement.parentNode.insertBefore(selector, scannerElement);
                }
            }

            // Clear existing options
            selector.innerHTML = "";

            // Add cameras to selector
            availableCameras.forEach((camera, index) => {
                const option = document.createElement("option");
                option.value = camera.id;
                option.textContent = camera.label || `Camera ${index + 1}`;
                selector.appendChild(option);
            });

            // Try to select the rear/environment camera by default
            let defaultCamera = availableCameras.find(camera =>
                camera.label.toLowerCase().includes("back") ||
                camera.label.toLowerCase().includes("rear") ||
                camera.label.toLowerCase().includes("environment")
            );

            if (!defaultCamera) {
                defaultCamera = availableCameras[availableCameras.length - 1];
            }

            currentCameraId = defaultCamera.id;
            selector.value = currentCameraId;

            // Create scanner
            html5QrCode = new Html5Qrcode(elementId);

            const config = {
                fps: 10,
                qrbox: { width: 250, height: 150 }
            };

            // Function to start selected camera
            const startCamera = async (cameraId) => {
                if (html5QrCode.isScanning) {
                    await html5QrCode.stop();
                }

                currentCameraId = cameraId;

                await html5QrCode.start(
                    cameraId,
                    config,
                    (decodedText, decodedResult) => {
                        const now = Date.now();

                        if (
                            decodedText !== lastScannedCode ||
                            (now - lastScannedTime) > COOLDOWN_MS
                        ) {
                            lastScannedCode = decodedText;
                            lastScannedTime = now;

                            // Audio feedback
                            const playBeep = () => {
                                try {
                                    const audioCtx = new (
                                        window.AudioContext ||
                                        window.webkitAudioContext
                                    )();

                                    const oscillator = audioCtx.createOscillator();
                                    const gainNode = audioCtx.createGain();

                                    oscillator.connect(gainNode);
                                    gainNode.connect(audioCtx.destination);

                                    oscillator.type = 'sine';
                                    oscillator.frequency.setValueAtTime(
                                        880,
                                        audioCtx.currentTime
                                    );

                                    gainNode.gain.setValueAtTime(
                                        0.1,
                                        audioCtx.currentTime
                                    );

                                    gainNode.gain.exponentialRampToValueAtTime(
                                        0.01,
                                        audioCtx.currentTime + 0.1
                                    );

                                    oscillator.start();
                                    oscillator.stop(
                                        audioCtx.currentTime + 0.1
                                    );
                                } catch (e) {
                                    console.error(
                                        "Web Audio fallback failed",
                                        e
                                    );
                                }
                            };

                            try {
                                const audio = new Audio('/beep.mp3');

                                audio.play().catch(err => {
                                    console.warn(
                                        "MP3 play failed, using fallback",
                                        err
                                    );
                                    playBeep();
                                });
                            } catch (e) {
                                playBeep();
                            }

                            // Capture image from video stream
                            let imageData = null;

                            try {
                                const video = document.querySelector(
                                    `#${elementId} video`
                                );

                                if (video) {
                                    const canvas =
                                        document.createElement('canvas');

                                    canvas.width = video.videoWidth;
                                    canvas.height = video.videoHeight;

                                    const ctx = canvas.getContext('2d');

                                    ctx.drawImage(
                                        video,
                                        0,
                                        0,
                                        canvas.width,
                                        canvas.height
                                    );

                                    imageData =
                                        canvas.toDataURL(
                                            'image/jpeg',
                                            0.3
                                        );
                                }
                            } catch (e) {
                                console.error(
                                    "Failed to capture image",
                                    e
                                );
                            }

                            console.log(
                                "Barcode detected:",
                                decodedText
                            );

                            dotNetHelper
                                .invokeMethodAsync(
                                    'HandleBarcodeDetected',
                                    decodedText,
                                    imageData
                                )
                                .then(() => {
                                    console.log(
                                        "Successfully invoked HandleBarcodeDetected"
                                    );

                                    // Visual feedback
                                    const element =
                                        document.getElementById(
                                            elementId
                                        );

                                    if (element) {
                                        element.style.border =
                                            "5px solid #28a745";

                                        setTimeout(() => {
                                            element.style.border =
                                                "none";
                                        }, 500);
                                    }
                                })
                                .catch(err => {
                                    console.error(
                                        "Error invoking HandleBarcodeDetected:",
                                        err
                                    );

                                    const element =
                                        document.getElementById(
                                            elementId
                                        );

                                    if (element) {
                                        element.style.border =
                                            "5px solid #dc3545";

                                        setTimeout(() => {
                                            element.style.border =
                                                "none";
                                        }, 500);
                                    }
                                });
                        }
                    },
                    (errorMessage) => {
                        // Ignore scan errors
                    }
                );
            };

            // Start the default camera
            await startCamera(currentCameraId);

            // Change camera when selector changes
            selector.onchange = async function () {
                try {
                    await startCamera(this.value);
                } catch (err) {
                    console.error(
                        "Unable to switch camera",
                        err
                    );
                }
            };

        } catch (err) {
            console.error(
                "Unable to start scanning",
                err
            );

            throw err;
        }
    },

    stop: async function () {
        if (html5QrCode && html5QrCode.isScanning) {
            await html5QrCode.stop();
            html5QrCode = null;
        }

        currentCameraId = null;
    }
};
