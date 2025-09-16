// 前端内容去重器
class ContentDeduplicator {
    constructor() {
        this.seenContent = new Set();
        this.contentHistory = [];
        this.maxHistory = 200;
        this.similarityThreshold = 0.95;
    }

    // 生成内容hash
    generateHash(content) {
        if (!content || typeof content !== 'string') return null;

        let hash = 0;
        for (let i = 0; i < content.length; i++) {
            const char = content.charCodeAt(i);
            hash = ((hash << 5) - hash) + char;
            hash = hash & hash; // 转换为32位整数
        }
        return hash.toString();
    }

    // 计算文本相似度（简化版）
    calculateSimilarity(text1, text2) {
        if (!text1 || !text2) return 0;
        if (text1 === text2) return 1;

        const shorter = text1.length < text2.length ? text1 : text2;
        const longer = text1.length >= text2.length ? text1 : text2;

        if (shorter.length === 0) return 0;

        // 简单的字符匹配计算
        let matches = 0;
        for (let i = 0; i < shorter.length; i++) {
            if (longer.includes(shorter[i])) {
                matches++;
            }
        }

        return matches / longer.length;
    }

    // 检测重复句子模式
    detectRepeatedPatterns(content) {
        const sentences = content.split(/[.!?。！？]+/).filter(s => s.trim());
        if (sentences.length < 2) return false;

        // 检查是否有重复的句子
        const sentenceSet = new Set();
        for (const sentence of sentences) {
            const trimmed = sentence.trim();
            if (trimmed && sentenceSet.has(trimmed)) {
                console.log('Detected repeated sentence pattern:', trimmed);
                return true;
            }
            sentenceSet.add(trimmed);
        }

        return false;
    }

    // 检查是否为重复内容
    isDuplicateContent(newContent) {
        if (!newContent || typeof newContent !== 'string') return false;

        const trimmedContent = newContent.trim();
        if (!trimmedContent) return false;

        // 1. 检查完全重复
        const contentHash = this.generateHash(trimmedContent);
        if (this.seenContent.has(contentHash)) {
            console.log('Frontend duplicate content detected (exact):', trimmedContent.substring(0, 50));
            return true;
        }

        // 2. 检查重复句子模式
        if (this.detectRepeatedPatterns(trimmedContent)) {
            return true;
        }

        // 3. 检查与最近内容的相似度
        for (let i = Math.max(0, this.contentHistory.length - 10); i < this.contentHistory.length; i++) {
            const similarity = this.calculateSimilarity(trimmedContent, this.contentHistory[i]);
            if (similarity > this.similarityThreshold) {
                console.log('Frontend duplicate content detected (similar):', similarity);
                return true;
            }
        }

        return false;
    }

    // 添加新内容到历史记录
    addContent(content) {
        if (!content || typeof content !== 'string') return;

        const trimmedContent = content.trim();
        if (!trimmedContent) return;

        const contentHash = this.generateHash(trimmedContent);
        this.seenContent.add(contentHash);
        this.contentHistory.push(trimmedContent);

        // 控制历史记录大小
        if (this.contentHistory.length > this.maxHistory) {
            this.contentHistory.shift();
        }
    }

    // 清理重复内容（移除重复的句子）
    cleanContent(content) {
        if (!content || typeof content !== 'string') return content;

        const sentences = content.split(/([.!?。！？]+)/).filter(s => s.trim());
        const uniqueSentences = [];
        const seenSentences = new Set();

        for (let i = 0; i < sentences.length; i += 2) {
            const sentence = sentences[i]?.trim();
            const punctuation = sentences[i + 1] || '';

            if (sentence && !seenSentences.has(sentence)) {
                seenSentences.add(sentence);
                uniqueSentences.push(sentence + punctuation);
            }
        }

        return uniqueSentences.join('');
    }
}

class ChatApp {
    constructor() {
        this.chatMessages = document.getElementById('chatMessages');
        this.messageInput = document.getElementById('messageInput');
        this.sendButton = document.getElementById('sendButton');

        this.currentAssistantMessage = null;
        this.isStreaming = false;

        // 前端去重机制
        this.contentDeduplicator = new ContentDeduplicator();

        this.initEventListeners();
    }
    
    initEventListeners() {
        // Enter 键发送消息
        this.messageInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                this.sendMessage();
            }
        });
        
        // 自动调整输入框高度
        this.messageInput.addEventListener('input', () => {
            this.autoResize();
        });
    }
    
    autoResize() {
        this.messageInput.style.height = 'auto';
        this.messageInput.style.height = Math.min(this.messageInput.scrollHeight, 120) + 'px';
    }
    
    async sendMessage() {
        const message = this.messageInput.value.trim();
        if (!message || this.isStreaming) return;
        
        // 添加用户消息到界面
        this.addMessage('user', message);
        
        // 清空输入框
        this.messageInput.value = '';
        this.autoResize();
        
        // 禁用发送按钮和输入框
        this.setInputState(false);
        
        // 创建助手消息容器
        this.currentAssistantMessage = this.addMessage('assistant', '');
        this.showLoading();
        
        try {
            await this.streamChatCompletion(message);
        } catch (error) {
            console.error('Chat error:', error);
            this.updateCurrentMessage(`错误: ${error.message}`);
        } finally {
            this.setInputState(true);
            this.isStreaming = false;
            this.currentAssistantMessage = null;
        }
    }
    
    async streamChatCompletion(message) {
        this.isStreaming = true;
        
        const requestBody = {
            model: 'deepseek-chat',
            messages: [
                { role: 'user', content: message }
            ],
            stream: true
        };
        
        const response = await fetch('http://localhost:9001/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(requestBody)
        });
        
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }
        
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        
        // 清除加载提示
        this.hideLoading();
        
        try {
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                
                buffer += decoder.decode(value, { stream: true });
                
                // 处理可能包含多个 SSE 事件的数据
                const lines = buffer.split('\n');
                buffer = lines.pop(); // 保留可能不完整的最后一行
                
                for (const line of lines) {
                    if (line.startsWith('data: ')) {
                        const data = line.slice(6);
                        
                        if (data === '[DONE]') {
                            return; // 流结束
                        }
                        
                        try {
                            const parsed = JSON.parse(data);
                            this.handleStreamChunk(parsed);
                        } catch (parseError) {
                            console.warn('Failed to parse SSE data:', data);
                        }
                    }
                }
            }
        } finally {
            reader.releaseLock();
        }
    }
    
    handleStreamChunk(data) {
        if (data.choices && data.choices[0] && data.choices[0].delta) {
            const delta = data.choices[0].delta;

            if (delta.content) {
                // 前端去重检查
                if (!this.contentDeduplicator.isDuplicateContent(delta.content)) {
                    // 清理内容中的重复句子
                    const cleanedContent = this.contentDeduplicator.cleanContent(delta.content);

                    if (cleanedContent && cleanedContent.trim()) {
                        this.contentDeduplicator.addContent(cleanedContent);
                        this.appendToCurrentMessage(cleanedContent);
                    }
                } else {
                    console.log('Skipping duplicate content chunk:', delta.content.substring(0, 50));
                }
            }
        }

        if (data.error) {
            this.updateCurrentMessage(`错误: ${data.error.message}`);
        }
    }
    
    addMessage(role, content) {
        const messageDiv = document.createElement('div');
        messageDiv.className = `message ${role}`;
        
        const contentDiv = document.createElement('div');
        contentDiv.className = 'message-content';
        
        if (role === 'assistant') {
            // 为助手消息使用 markdown 渲染
            contentDiv.innerHTML = marked.parse(content || '');
        } else {
            // 用户消息直接显示文本
            contentDiv.textContent = content;
        }
        
        messageDiv.appendChild(contentDiv);
        this.chatMessages.appendChild(messageDiv);
        this.scrollToBottom();
        
        return contentDiv;
    }
    
    appendToCurrentMessage(content) {
        if (!this.currentAssistantMessage) return;
        
        // 获取当前消息内容
        const currentText = this.currentAssistantMessage.getAttribute('data-raw-content') || '';
        const newText = currentText + content;
        
        // 保存原始文本用于增量更新
        this.currentAssistantMessage.setAttribute('data-raw-content', newText);
        
        // 渲染 markdown
        this.currentAssistantMessage.innerHTML = marked.parse(newText);
        this.scrollToBottom();
    }
    
    updateCurrentMessage(content) {
        if (!this.currentAssistantMessage) return;
        
        this.currentAssistantMessage.setAttribute('data-raw-content', content);
        this.currentAssistantMessage.innerHTML = marked.parse(content);
        this.scrollToBottom();
    }
    
    showLoading() {
        if (!this.currentAssistantMessage) return;
        
        this.currentAssistantMessage.innerHTML = `
            <div class="loading">
                正在思考中
                <div class="loading-dots">
                    <span></span>
                    <span></span>
                    <span></span>
                </div>
            </div>
        `;
    }
    
    hideLoading() {
        if (!this.currentAssistantMessage) return;
        this.currentAssistantMessage.innerHTML = '';
    }
    
    setInputState(enabled) {
        this.messageInput.disabled = !enabled;
        this.sendButton.disabled = !enabled;
        
        if (enabled) {
            this.messageInput.focus();
        }
    }
    
    scrollToBottom() {
        this.chatMessages.scrollTop = this.chatMessages.scrollHeight;
    }
}

// 全局函数供HTML调用
function sendMessage() {
    if (window.chatApp) {
        window.chatApp.sendMessage();
    }
}

// 初始化应用
document.addEventListener('DOMContentLoaded', () => {
    window.chatApp = new ChatApp();
    
    // 移除欢迎消息
    const welcomeMessage = document.querySelector('.welcome-message');
    if (welcomeMessage) {
        setTimeout(() => {
            welcomeMessage.style.opacity = '0.7';
        }, 2000);
    }
});