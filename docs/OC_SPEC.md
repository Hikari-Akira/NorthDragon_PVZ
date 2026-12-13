# 数据配置规范（`data/`）

所有游戏内容均通过 JSON 配置并由 `src/content/` 在构建时自动扫描收集，再经 `Zod` 进行结构与交叉引用校验。

---

## 目录结构

- `data/ocs/<id>.json`：群友 OC 档案（一角色一文件）
- `data/equipment/<id>.json`：敌方复制体装备（裸装无需配置）
- `data/levels/<id>.json`：关卡地图尺寸、可用配置与波次

> **重要约定**：所有 `id` 必须为**永久稳定标识**（推荐小写字母、数字、下划线或短横线，如 `northfield_demo`）。日后角色改显示名时，只修改 `name`，不要修改 `id`，以免旧存档失效。

---

## 1. OC 配置 (`data/ocs/*.json`)

### 字段说明（Phase 0A 基线）
- `id` *(string, 必填)*：永久 OC ID，必须全局唯一且建议与文件名一致。
- `name` *(string, 必填)*：游戏内展示名称。
- `author` *(string, 可选)*：OC 创作者/群友昵称。
- `description` *(string, 必填)*：图鉴简介与群内设定文案。
- `artwork` *(string, 必填)*：立绘相对路径（例如 `./assets/ocs/demo.png`，对应 `public/assets/ocs/demo.png`；若文件暂不存在，渲染层会自动回退为占位卡片）。
- `themeColor` *(string, 必填)*：占位卡与特效主色调（Hex 颜色，如 `#4a90d9`）。
- `defenderForms` *(array, 必填，可为空数组但建议至少 1 个)*：该 OC 作为守方出战的形态列表：
  - `formId` *(string, 必填)*：形态永久 ID，例如 `base`（全局唯一键为 `ocId:formId`）。
  - `formName` *(string, 必填)*：形态显示名（如 `"常规形态"`）。
  - `archetype` *("producer" | "shooter" | "blocker", Phase 0 基础模板)*：技能模板类型。
  - `cost` *(number)*：部署所需资源。
  - `cooldownSec` *(number)*：卡槽冷却秒数。
  - `maxHp` *(number)*：生命上限。
  - `params` *(object)*：模板参数（不同模板对应不同字段，Phase 0B 随战斗核心细化）。
  - `customHookId` *(string, 可选)*：已注册的特殊机制 Hook ID（禁止写代码片段）。
- `clonePrototype` *(object, 可选)*：仅当该 OC 也作为敌方复制体原型时填写：
  - `prototypeId` *(string, 必填)*：复制体原型永久 ID。
  - `displayName` *(string, 必填)*：敌方名称。
  - `baseHp` *(number)*：基础本体耐久。
  - `baseSpeed` *(number)*：基础移动速度（逻辑像素/秒）。
  - `attackDamage` *(number)*：啃食/攻击伤害。
  - `attackIntervalSec` *(number)*：攻击间隔秒数。
  - `artwork` *(string, 可选)*：敌方专用贴图路径；不填时沿用 OC 的 `artwork`。

---

## 2. 装备配置 (`data/equipment/*.json`)

- `id` *(string, 必填)*：装备永久 ID。
- `name` *(string, 必填)*：装备名称。
- `armorHp` *(number, > 0)*：装备提供的额外护甲耐久（超额伤害会穿透作用于本体）。
- `speedMultiplier` *(number, > 0)*：穿戴时的移速倍率（破甲后立即移除）。
- `attackMultiplier` *(number, > 0)*：穿戴时的攻击倍率（破甲后立即移除）。
- `overlayColor` *(string, 必填)*：占位与挂件区分色。
- `icon` *(string, 可选)*：挂件相对路径（如 `./assets/equipment/bucket.png`）。
- `breakRewardResource` *(number, >= 0, 可选)*：首次破甲时掉落的额外资源。

---

## 3. 关卡配置 (`data/levels/*.json`)

- `id` *(string, 必填)*：关卡永久 ID。
- `name` *(string, 必填)*：关卡名称。
- `rows` *(number, 默认 5)*、`cols` *(number, 默认 9)*：棋盘行列数。
- `startingResource` *(number)*：初始资源。
- `ambientGainPerSec` *(number)*：微弱基础自动回费速度（防卡死）。
- `waves` *(array)*：波次与刷怪序列（将在 Phase 0B 细化具体字段）。
