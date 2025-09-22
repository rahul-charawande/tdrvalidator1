const { Level } = require("level");

// Create or open LevelDB database
const db = new Level("./blockchainDB", { valueEncoding: "json" });


async function saveToLevelDB(block) {
  try {
    await db.put(block.blockID, block);
    console.log(`✅ Block ${block.blockID} saved to LevelDB`);
  } catch (err) {
    console.error("❌ Error saving to LevelDB:", err);
  }               
}

//module.exports = saveToLevelDB;


// Function to get all blocks from LevelDB
async function getAllBlocks() {
  const blocks = [];
  try {
    for await (const [key, value] of db.iterator()) {
      blocks.push(value);
    }
    console.log("📦 All blocks from LevelDB:", blocks);
    return blocks;
  } catch (err) {
    console.error("❌ Error reading from LevelDB:", err);
    return [];
  }
}

module.exports = { saveToLevelDB, getAllBlocks };