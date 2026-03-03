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

    // 4. Define the mosaic block size for analysis (higher value = faster but less accurate)
    const analysisPixelation = 8; // Smaller value = higher res analysis
    const tempWidth = displayWidth / analysisPixelation;
    const tempHeight = displayHeight / analysisPixelation;

    // Create an offscreen canvas for the segmentation analysis
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = tempWidth;
    tempCanvas.height = tempHeight;
    const tempCtx = tempCanvas.getContext('2d');

    // Create another offscreen canvas for rendering the dynamic mosaic
    const mosaicCanvas = document.createElement('canvas');
    const mosaicCtx = mosaicCanvas.getContext('2d');

    // Constants for mapping person size to pixelation
    const minPixelation = 10; // When person is close
    const maxPixelation = 40; // When person is far
    const minAreaRatio = 0.05; // Smallest expected person area ratio
    const maxAreaRatio = 0.6;  // Largest expected person area ratio

    // 5. Start the animation loop
    async function draw() {
        try {
            // Draw the video to the small analysis canvas
            tempCtx.drawImage(video, 0, 0, tempWidth, tempHeight);

            // Run segmentation on the small image
            const segmentation = await net.segmentPersonParts(tempCanvas);
            const mask = bodyPix.toMask(segmentation);

            // --- Dynamic Pixelation Calculation ---
            let dynamicPixelation = maxPixelation; // Default to max if no person
            const poses = segmentation.allPoses;
            if (poses && poses.length > 0) {
                let minX = tempWidth, minY = tempHeight, maxX = 0, maxY = 0;
                poses[0].keypoints.forEach(keypoint => {
                    minX = Math.min(minX, keypoint.position.x);
                    minY = Math.min(minY, keypoint.position.y);
                    maxX = Math.max(maxX, keypoint.position.x);
                    maxY = Math.max(maxY, keypoint.position.y);
                });

                const boxArea = (maxX - minX) * (maxY - minY);
                const totalArea = tempWidth * tempHeight;
                const areaRatio = boxArea / totalArea;

                const clampedRatio = Math.max(minAreaRatio, Math.min(maxAreaRatio, areaRatio));
                const normalizedRatio = (clampedRatio - minAreaRatio) / (maxAreaRatio - minAreaRatio);

                dynamicPixelation = maxPixelation - (normalizedRatio * (maxPixelation - minPixelation));
            }

            // --- Background Drawing ---
            const mosaicWidth = displayWidth / dynamicPixelation;
            const mosaicHeight = displayHeight / dynamicPixelation;
            if (mosaicCanvas.width !== mosaicWidth) {
                mosaicCanvas.width = mosaicWidth;
                mosaicCanvas.height = mosaicHeight;
            }
            mosaicCtx.drawImage(video, 0, 0, mosaicWidth, mosaicHeight);
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(mosaicCanvas, 0, 0, displayWidth, displayHeight);

            // --- Person Drawing ---
            ctx.imageSmoothingEnabled = true;
            for (let y = 0; y < tempHeight; y++) {
                for (let x = 0; x < tempWidth; x++) {
                    const index = x + y * tempWidth;
                    if (mask.data[index]) {
                        const sourceWidth = video.videoWidth / tempWidth;
                        const sourceHeight = video.videoHeight / tempHeight;
                        const sourceX = x * sourceWidth;
                        const sourceY = y * sourceHeight;

                        const destX = x * analysisPixelation;
                        const destY = y * analysisPixelation;

                        ctx.drawImage(video, sourceX, sourceY, sourceWidth, sourceHeight, destX, destY, analysisPixelation, analysisPixelation);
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