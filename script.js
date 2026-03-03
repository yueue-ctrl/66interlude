const video = document.getElementById('video');
const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');

// Function to set up the camera and start playing the video
async function setupCamera() {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    video.srcObject = stream;

    // Return a promise that resolves when the video is ready to play
    return new Promise((resolve) => {
        video.onloadedmetadata = () => {
            video.play();
            resolve(video);
        };
    });
}

// The main function to run the application
async function run() {
    // 1. Wait for the camera to be ready
    await setupCamera();

    // 2. Now that the video is playing, get the final dimensions of the container
    const mainScreen = document.querySelector('.main-screen');
    const displayWidth = mainScreen.offsetWidth;
    const displayHeight = mainScreen.offsetHeight;

    // Set the canvas drawing buffer size to match its display size
    canvas.width = displayWidth;
    canvas.height = displayHeight;

    // 3. Load the BodyPix model with performance-friendly settings
    const net = await bodyPix.load({
        architecture: 'MobileNetV1',
        outputStride: 16,
        multiplier: 0.75,
        quantBytes: 2
    });

    // 4. Define the mosaic block size
    const pixelation = 20;
    const tempWidth = displayWidth / pixelation;
    const tempHeight = displayHeight / pixelation;

    // Create a single offscreen canvas to reuse for performance
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = tempWidth;
    tempCanvas.height = tempHeight;
    const tempCtx = tempCanvas.getContext('2d');

    // 5. Start the animation loop
    async function draw() {
        try {
            // Draw the current video frame to the small temporary canvas to create a pixelated version
            tempCtx.drawImage(video, 0, 0, tempWidth, tempHeight);

            // Run segmentation on the small, pixelated image for performance
            const segmentation = await net.segmentPerson(tempCanvas);
            const mask = bodyPix.toMask(segmentation);

            // Draw the pixelated video as the background
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(tempCanvas, 0, 0, displayWidth, displayHeight);

            // Set smoothing for drawing the person. This will make the person's video look normal.
            ctx.imageSmoothingEnabled = true;

            // Loop through the mask data and draw the person from the original video
            for (let y = 0; y < tempHeight; y++) {
                for (let x = 0; x < tempWidth; x++) {
                    const index = x + y * tempWidth;
                    // If the mask data for this pixel is not 0, it's part of the person
                    if (mask.data[index]) {
                        const sourceWidth = video.videoWidth / tempWidth;
                        const sourceHeight = video.videoHeight / tempHeight;
                        const sourceX = x * sourceWidth;
                        const sourceY = y * sourceHeight;

                        const destX = x * pixelation;
                        const destY = y * pixelation;

                        // Draw the corresponding part of the original video on top of the pixelated background
                        ctx.drawImage(video, sourceX, sourceY, sourceWidth, sourceHeight, destX, destY, pixelation, pixelation);
                    }
                }
            }
        } catch (err) {
            console.error("Error in draw loop:", err);
        }

        // Request the next frame to continue the animation
        requestAnimationFrame(draw);
    }

    // Kick off the first frame
    draw();
}

// Run the main function only once the entire window (including CSS) has loaded
window.onload = run;