// index.js (CommonJS)
const express = require("express");
const multer = require("multer");
const Tesseract = require("tesseract.js");
const pdfParse = require("pdf-parse");
const say = require("say");
const path = require("path");
const fs = require("fs");
const cors = require("cors");

const app = express();
app.use(cors());
// Configure multer to accept various file types
const upload = multer({ 
  dest: "uploads/",
  fileFilter: (req, file, cb) => {
    // Accept images and PDFs
    const allowedTypes = /jpeg|jpg|png|gif|bmp|tiff|pdf/;
    const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = allowedTypes.test(file.mimetype);
    
    if (mimetype && extname) {
      return cb(null, true);
    } else {
      cb(new Error('Only images (JPEG, JPG, PNG, GIF, BMP, TIFF) and PDF files are allowed!'));
    }
  }
});

// Helper function to determine if file is PDF
const isPDF = (filePath, originalName) => {
  return path.extname(originalName).toLowerCase() === '.pdf' || 
         path.extname(filePath).toLowerCase() === '.pdf';
};

// Helper function to process PDF
const processPDF = async (filePath) => {
  try {
    const dataBuffer = fs.readFileSync(filePath);
    const data = await pdfParse(dataBuffer);
    return data.text;
  } catch (error) {
    throw new Error(`PDF processing failed: ${error.message}`);
  }
};

// Helper function to process image with OCR
const processImage = async (filePath) => {
  try {
    const { data: { text } } = await Tesseract.recognize(filePath, "eng", {
      logger: m => console.log(m) // Optional: log OCR progress
    });
    return text;
  } catch (error) {
    throw new Error(`OCR processing failed: ${error.message}`);
  }
};

// Main processing endpoint
app.post("/process", upload.single("file"), async (req, res) => {
  let filePath = null;
  
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No file uploaded." });
    }

    filePath = path.resolve(req.file.path);
    console.log("Processing file:", req.file.originalname);
    console.log("File path:", filePath);
    
    let extractedText = "";
    
    // Determine file type and process accordingly
    if (isPDF(filePath, req.file.originalname)) {
      console.log("Processing as PDF...");
      extractedText = await processPDF(filePath);
    } else {
      console.log("Processing as image with OCR...");
      extractedText = await processImage(filePath);
    }

    console.log("Extracted text length:", extractedText.length);
    console.log("Extracted text preview:", extractedText.substring(0, 200) + "...");

    // Clean up the text a bit (remove excessive whitespace)
    extractedText = extractedText.replace(/\s+/g, ' ').trim();

    if (!extractedText) {
      return res.status(400).json({ 
        error: "No text could be extracted from the file.",
        extractedText: ""
      });
    }

    // Speak it aloud on the server machine
    // Note: Limit text length for TTS to avoid very long speech
    const textToSpeak = extractedText.length > 500 ? 
      extractedText.substring(0, 500) + "... and more" : 
      extractedText;
    
    say.speak(textToSpeak);

    res.json({ 
      extractedText: extractedText,
      fileType: isPDF(filePath, req.file.originalname) ? 'PDF' : 'Image',
      textLength: extractedText.length
    });

  } catch (err) {
    console.error("Processing error:", err);
    
    // Provide more specific error messages
    let errorMessage = "Error processing document.";
    if (err.message.includes('PDF processing failed')) {
      errorMessage = "Error processing PDF file.";
    } else if (err.message.includes('OCR processing failed')) {
      errorMessage = "Error processing image with OCR.";
    }
    
    res.status(500).json({ 
      error: errorMessage,
      details: err.message 
    });
  } finally {
    // Clean up uploaded file
    if (filePath && fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
        console.log("Cleaned up temporary file:", filePath);
      } catch (cleanupErr) {
        console.error("Error cleaning up file:", cleanupErr);
      }
    }
  }
});

// Health check endpoint
app.get("/health", (req, res) => {
  res.json({ status: "Server is running", timestamp: new Date().toISOString() });
});

// Error handling middleware
app.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'File too large' });
    }
  }
  
  if (error.message.includes('Only images')) {
    return res.status(400).json({ error: error.message });
  }
  
  res.status(500).json({ error: 'Something went wrong!' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  console.log("Supported file types: Images (JPEG, JPG, PNG, GIF, BMP, TIFF) and PDF");
});