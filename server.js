// validatorServer.js
const express = require("express");
const fs = require("fs");
const cors = require("cors");
const path = require("path");
const axios = require("axios"); // 👈 for cross-node calls

const { saveToLevelDB, getAllBlocks } = require("./saveToLevelDB");
const app = express();
const PORT = 5001;

// Middleware
app.use(cors());
app.use(express.json());

// File paths
const blocksToValidatePath = path.join(__dirname, "blockstovalidate.json");
const validatedBlocksPath = path.join(__dirname, "validatedblocks.json");

// Helper: read & write JSON
function readJSON(filePath) {
  try {
    const data = fs.readFileSync(filePath, "utf-8");
    return JSON.parse(data || "[]");
  } catch {
    return [];
  }
}
function writeJSON(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf-8");
}

// ✅ API: Get blocks
app.get("/api/blocks-to-validate", (req, res) => res.json(readJSON(blocksToValidatePath)));
app.get("/api/validated-blocks", (req, res) => res.json(readJSON(validatedBlocksPath)));

app.post("/api/broadcast-validation/:blockID", async (req, res) => {
  const { blockID } = req.params;
  const { validatorID, signature } = req.body;

  let blocksToValidate = readJSON(blocksToValidatePath);
  let validatedBlocks = readJSON(validatedBlocksPath);

  let block;

  // Check if block exists in validatedBlocks
  const validatedIdx = validatedBlocks.findIndex(b => b.blockID === blockID);
  if (validatedIdx >= 0) {
    block = validatedBlocks[validatedIdx];
  } else {
    // Move from pending to validated
    const pendingIdx = blocksToValidate.findIndex(b => b.blockID === blockID);
    if (pendingIdx === -1) return res.status(404).json({ error: "Block not found" });
    [block] = blocksToValidate.splice(pendingIdx, 1);
    validatedBlocks.push(block);
  }

  // Add validator signature
  block.validatorsSignature = block.validatorsSignature || [];
  block.validatorsSignature.push({ validatorID, signature, timestamp: Date.now() });

  // Update validatedBlocks
  const idx = validatedBlocks.findIndex(b => b.blockID === blockID);
  if (idx >= 0) validatedBlocks[idx] = block;
  else validatedBlocks.push(block);

  writeJSON(blocksToValidatePath, blocksToValidate);
  writeJSON(validatedBlocksPath, validatedBlocks);

  // Broadcast to all peers including creator
  // const peers = [5000, 5001, 5002, 5003].filter(p => p !== PORT);
  // for (const peer of peers) {
  //   try {
  //     await axios.post(`http://localhost:${peer}/api/receive-validation`, { block });
  //   } catch (err) {
  //     console.error(`Failed to sync with peer ${peer}:`, err.message);
  //   }
  // }


  // Broadcast to all peers including creator
  const peers = [
    "https://tdrvalidator1.onrender.com",
    "https://tdrvalidator2.onrender.com",
    "https://tdrcreator1.onrender.com",
  ];

  // Remove self if needed
  for (const peer of peers) {
    try {
      await axios.post(`${peer}/api/receive-validation`, { block });
    } catch (err) {
      console.error(`❌ Failed to sync with peer ${peer}:`, err.message);
    }
  }

  res.json({ message: "Block validated and broadcasted", block });
});




app.post("/api/receive-validation", async (req, res) => {
  const { block } = req.body;

  let validatedBlocks = readJSON(validatedBlocksPath);
  let blocksToValidate = readJSON(blocksToValidatePath);

  // First, check if block exists in validatedBlocks
  const validatedIdx = validatedBlocks.findIndex(b => b.blockID === block.blockID);
  if (validatedIdx >= 0) {
    // Update existing block in validatedBlocks
    validatedBlocks[validatedIdx] = block;
  } else {
    // Check if block exists in blocksToValidate
    const pendingIdx = blocksToValidate.findIndex(b => b.blockID === block.blockID);
    if (pendingIdx >= 0) {
      // Update block in blocksToValidate
      blocksToValidate[pendingIdx] = block;
    } else {
      // If block is not in either, add to blocksToValidate (optional)
      console.log("If block is not in either, add to blocksToValidate (optional)");
      blocksToValidate.push(block);
    }
  }

  // Save JSON files
  writeJSON(validatedBlocksPath, validatedBlocks);
  writeJSON(blocksToValidatePath, blocksToValidate);


  // Count valid signatures
  const validSignatures = (block.validatorsSignature || []).filter(sig => sig.signature).length;

  if (validSignatures >= 2) {
    try {
      // Save to LevelDB
      await saveToLevelDB(block);

      // Remove block from broadcasted_blocks.json
      validatedBlocks = validatedBlocks.filter(b => b.blockID !== block.blockID);
      writeJSON(validatedBlocksPath, validatedBlocks);

      console.log(`🚀 Block ${block.blockID} moved to LevelDB and removed from JSON`);
    } catch (err) {
      console.error("Error moving block to LevelDB:", err);
    }
  }




  res.json({ message: "Validation received and stored", block });
});




// ✅ API: Receive block from creator
app.post("/api/receive-block", (req, res) => {
  const { block } = req.body;

  let validatedBlocks = readJSON(validatedBlocksPath);
  let blocksToValidate = readJSON(blocksToValidatePath);

  // 1. Check if block is already validated
  const idx = validatedBlocks.findIndex((b) => b.blockID === block.blockID);
  if (idx >= 0) {
    // Update with new creator signature
    validatedBlocks[idx] = { ...validatedBlocks[idx], ...block };
    writeJSON(validatedBlocksPath, validatedBlocks);
    return res.json({ message: "Block updated in validated blocks", block });
  }

  // 2. If not validated, check if already pending
  const pendingIdx = blocksToValidate.findIndex((b) => b.blockID === block.blockID);
  if (pendingIdx === -1) {
    blocksToValidate.push(block);
    writeJSON(blocksToValidatePath, blocksToValidate);
    return res.json({ message: "Block added to blocks-to-validate", block });
  } else {
    // Already exists in pending → update
    blocksToValidate[pendingIdx] = { ...blocksToValidate[pendingIdx], ...block };
    writeJSON(blocksToValidatePath, blocksToValidate);
    return res.json({ message: "Block updated in blocks-to-validate", block });
  }
});





// Start
//app.listen(PORT, () => console.log(`🚀 Node running at http://localhost:${PORT}`));

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  getAllBlocks().then(blocks => {
    console.log("🔎 Blocks in DB:", blocks);
  });
});

