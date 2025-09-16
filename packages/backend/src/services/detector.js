function detectChinese(messages) {
  if (!messages || !Array.isArray(messages)) {
    return false;
  }

  // Extract user messages content
  const userContent = messages
    .filter(msg => msg.role === 'user')
    .map(msg => msg.content)
    .join(' ');

  if (!userContent.trim()) {
    return false;
  }

  // Calculate Chinese character ratio
  const chineseChars = userContent.match(/[\u4e00-\u9fff]/g) || [];
  const totalChars = userContent.replace(/\s/g, '').length;
  
  if (totalChars === 0) {
    return false;
  }

  const chineseRatio = chineseChars.length / totalChars;
  
  // Log detection results
  console.log(`Language detection - Chinese chars: ${chineseChars.length}, Total: ${totalChars}, Ratio: ${chineseRatio.toFixed(3)}`);
  
  // Threshold: > 30% Chinese characters
  return chineseRatio > 0.3;
}

module.exports = { detectChinese };