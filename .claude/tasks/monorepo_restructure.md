# Monorepo重构计划 (Monorepo Restructure Plan)

## 项目目标 (Project Goals)
将现有的translation-middleware项目重构为monorepo架构，并为后续添加前端页面做准备。

## 当前项目结构分析 (Current Structure Analysis)
```
translation-middleware/
├── app.js                    # 主入口文件
├── middleware/               # 中间件层
│   ├── error.js
│   ├── streaming.js
│   └── translation.js
├── services/                 # 服务层
│   ├── detector.js
│   ├── proxy.js
│   └── translator.js
├── utils/                    # 工具函数层
│   ├── buffer.js
│   ├── logger.js
│   └── sse.js
├── test/                     # 测试文件
│   └── streaming.test.js
├── package.json
└── 其他配置文件
```

## 目标Monorepo结构 (Target Monorepo Structure)
```
translation-middleware/
├── packages/                 # 主要包目录
│   ├── backend/             # 后端服务包
│   │   ├── src/
│   │   │   ├── app.js       # 主入口
│   │   │   ├── middleware/  # 中间件
│   │   │   ├── services/    # 服务层
│   │   │   └── utils/       # 工具函数
│   │   ├── test/            # 后端测试
│   │   ├── package.json     # 后端依赖
│   │   └── README.md        # 后端文档
│   ├── frontend/            # 前端包（预留）
│   │   ├── src/
│   │   ├── public/
│   │   ├── package.json
│   │   └── README.md
│   └── shared/              # 共享包（类型定义、常量等）
│       ├── src/
│       │   ├── types/       # 类型定义
│       │   └── constants/   # 共享常量
│       ├── package.json
│       └── README.md
├── tools/                   # 工具脚本
│   └── scripts/
├── docs/                    # 文档目录
├── package.json             # 根package.json（workspaces配置）
├── pnpm-workspace.yaml     # pnpm workspaces配置
├── .gitignore
└── README.md               # 主README
```

## 实施步骤 (Implementation Steps)

### 第一阶段: 基础结构创建 (Phase 1: Basic Structure Creation)
1. **创建monorepo基础目录结构**
   - 创建packages目录
   - 创建backend、shared包目录
   - 预留frontend目录

2. **配置包管理器工作区**
   - 创建根级package.json配置workspaces
   - 创建pnpm-workspace.yaml（推荐使用pnpm）
   - 配置包之间的依赖关系

3. **迁移后端代码**
   - 移动现有代码到packages/backend/src/
   - 保持原有目录结构（middleware/、services/、utils/）
   - 更新import路径

### 第二阶段: 包配置与优化 (Phase 2: Package Configuration & Optimization)
4. **配置后端包**
   - 创建packages/backend/package.json
   - 移动现有依赖到后端包
   - 配置构建脚本和启动脚本

5. **创建共享包**
   - 提取共享类型定义
   - 创建共享常量和工具函数
   - 配置包导出

6. **更新构建和部署配置**
   - 更新启动脚本
   - 配置测试脚本
   - 更新环境配置

### 第三阶段: 前端预备与文档 (Phase 3: Frontend Preparation & Documentation)
7. **预留前端包结构**
   - 创建frontend包基础结构
   - 配置前端技术栈选型（React/Vue/Next.js等）
   - 配置前后端通信接口

8. **完善文档和工具**
   - 更新README文档
   - 创建包的独立文档
   - 配置开发工具和脚本

## 技术决策 (Technical Decisions)

### 包管理器选择: pnpm
- **理由**: 更好的磁盘空间效率，严格的依赖管理，天然支持monorepo
- **alternatives**: npm workspaces, yarn workspaces

### 目录结构设计原则
- **分离关注点**: backend/frontend/shared清晰分离
- **扩展性**: 便于后续添加新的包（如mobile、desktop等）
- **开发体验**: 保持现有代码结构，最小化学习成本

### 依赖管理策略
- **共享依赖**: 在根级安装通用开发工具（eslint、prettier等）
- **包特有依赖**: 在各自包中管理运行时依赖
- **版本管理**: 使用统一版本管理策略

## 风险评估 (Risk Assessment)

### 高风险
- **路径引用变更**: 需要仔细检查所有import/require路径
- **构建脚本调整**: 需要重新配置启动、测试、部署脚本

### 中风险
- **依赖版本冲突**: 需要仔细管理包之间的依赖版本
- **开发工具配置**: IDE、调试器等需要重新配置

### 低风险
- **文档更新**: 需要同步更新相关文档

## 成功指标 (Success Criteria)
1. ✅ 后端服务正常启动和运行
2. ✅ 所有现有API功能保持不变
3. ✅ 测试全部通过
4. ✅ 构建和部署脚本正常工作
5. ✅ 为前端开发做好基础准备
6. ✅ 代码结构清晰，易于维护和扩展

## 后续计划 (Future Plans)
- 添加前端应用（管理界面、监控面板等）
- 集成CI/CD配置
- 添加更多共享工具和类型定义
- 考虑添加移动端或桌面端包

## 预计工期
- 第一阶段: 2-3小时
- 第二阶段: 1-2小时  
- 第三阶段: 1小时
- **总计**: 4-6小时