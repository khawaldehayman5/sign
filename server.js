const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { PDFDocument } = require('pdf-lib');

const app = express();
const port = process.env.PORT || 3000;

// Configure storage
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = './uploads';
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir);
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    cb(null, Date.now() + '-' + file.originalname);
  }
});

const upload = multer({ 
  storage: storage,
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are allowed!'));
    }
  }
});

// Middleware
app.set('view engine', 'ejs');
app.use(express.static('public'));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use('/uploads', express.static('uploads'));

// Routes
app.get('/', (req, res) => {
  res.render('index');
});

app.post('/upload', upload.single('pdf'), (req, res) => {
  if (!req.file) {
    return res.status(400).send('No file uploaded');
  }
  res.json({ 
    success: true, 
    filename: req.file.filename,
    path: `/uploads/${req.file.filename}`
  });
});

app.post('/save', async (req, res) => {
  try {
    const { originalFile, drawings } = req.body;
    
    // Read the original PDF
    const pdfPath = path.join(__dirname, 'uploads', originalFile);
    const existingPdfBytes = fs.readFileSync(pdfPath);
    
    // Load PDF with pdf-lib
    const pdfDoc = await PDFDocument.load(existingPdfBytes);
    const pages = pdfDoc.getPages();
    
    // Process drawings for each page
    for (const pageNum in drawings) {
      const pageIndex = parseInt(pageNum) - 1; // Convert to 0-based index
      if (pageIndex < 0 || pageIndex >= pages.length) continue;
      
      const page = pages[pageIndex];
      const { width: pdfWidth, height: pdfHeight } = page.getSize();
      const pageDrawings = drawings[pageNum];
      
      // Draw each path on the page
      pageDrawings.forEach(drawing => {
        const { points, color, lineWidth, canvasWidth, canvasHeight } = drawing;
        
        // Calculate scale factors between canvas and PDF coordinates
        const scaleX = pdfWidth / canvasWidth;
        const scaleY = pdfHeight / canvasHeight;
        
        // Convert hex to RGB
        const r = parseInt(color.slice(1, 3), 16) / 255;
        const g = parseInt(color.slice(3, 5), 16) / 255;
        const b = parseInt(color.slice(5, 7), 16) / 255;
        
        // Draw the path with proper coordinate transformation
        for (let i = 0; i < points.length - 1; i++) {
          const start = points[i];
          const end = points[i + 1];
          
          // Transform coordinates: scale to PDF size and flip Y-axis
          const startX = start.x * scaleX;
          const startY = pdfHeight - (start.y * scaleY);
          const endX = end.x * scaleX;
          const endY = pdfHeight - (end.y * scaleY);
          
          page.drawLine({
            start: { x: startX, y: startY },
            end: { x: endX, y: endY },
            thickness: lineWidth * scaleX, // Scale line width too
            color: { type: 'RGB', red: r, green: g, blue: b }
          });
        }
        
        // Draw a circle at the first point if it's a single click
        if (points.length === 1) {
          const point = points[0];
          const x = point.x * scaleX;
          const y = pdfHeight - (point.y * scaleY);
          const radius = (lineWidth * scaleX) / 2;
          
          page.drawCircle({
            x: x,
            y: y,
            size: radius,
            color: { type: 'RGB', red: r, green: g, blue: b }
          });
        }
      });
    }
    
    // Save the modified PDF
    const pdfBytes = await pdfDoc.save();
    const outputFilename = `edited-${Date.now()}.pdf`;
    const outputPath = path.join(__dirname, 'uploads', outputFilename);
    
    fs.writeFileSync(outputPath, pdfBytes);
    
    res.json({ 
      success: true, 
      filename: outputFilename,
      downloadUrl: `/uploads/${outputFilename}`
    });
  } catch (error) {
    console.error('Error saving PDF:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

app.listen(port, '0.0.0.0', () => {
  console.log(`PDF Drawing App running at http://localhost:${port}`);
});
