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

### 字段说明（Phase 0C.3）
- `id` *(string, 必填)*：永久 OC ID，必须全局唯一且建议与文件名一致。
- `name` *(string, 必填)*：游戏内展示名称。
- `author` *(string, 可选)*：OC 创作者/群友昵称。
- `description` *(string, 必填)*：图鉴简介与群内设定文案。
- `artwork` *(string, 必填)*：立绘相对路径（例如 `./assets/ocs/demo.png`，对应 `public/assets/ocs/demo.png`；若文件暂不存在，渲染层会自动回退为占位卡片）。
- `portrait` 为可选的图鉴立绘，使用 `./assets/...` 相对路径。战场与头像继续用 `artwork` 的透明图。
- `battleSheet` 可选，填写射手动作图相对路径。第一行按三个正方形格子横排蓄力、出手、待机，角色自带朝右方向。只读第一行，其他区域不参与游戏。没有动作图的角色沿用 `artwork`。
- `facesLeft` 标明战斗图原本是否朝左，默认朝右。守方在场上朝右，未另配贴图的复制体朝左并以紫色区分。专用攻方贴图应朝左。
- `themeColor` *(string, 必填)*：占位卡与特效主色调（Hex 颜色，如 `#4a90d9`）。
- `defenderForms` *(array, 必填，可为空数组但建议至少 1 个)*：该 OC 作为守方出战的形态列表：
  - `formId` *(string, 必填)*：形态永久 ID，例如 `base`（全局唯一键为 `ocId:formId`）。
  - `formName` *(string, 必填)*：形态显示名（如 `"常规形态"`）。
  - `archetype` *("producer" | "shooter" | "blocker", Phase 0 基础模板)*：技能模板类型。
  - `cost` *(number)*：部署消耗的 GP。
  - `cooldownSec` *(number)*：卡槽冷却秒数。
  - `maxHp` *(number)*：生命上限。
  - `params` *(object)*：严格按下表填写，缺少或多写字段都会在加载时报错。
  - `customHookId` *(string, 可选)*：已注册的特殊机制 Hook ID（禁止写代码片段）。
- `clonePrototype` *(object, 可选)*：仅当该 OC 也作为敌方复制体原型时填写：
  - `prototypeId` *(string, 必填)*：复制体原型永久 ID。
  - `displayName` *(string, 必填)*：敌方名称。
  - `baseHp` *(number)*：基础本体耐久。
  - `baseSpeed` *(number)*：基础移动速度（逻辑像素/秒）。
  - `attackDamage` *(number)*：啃食/攻击伤害。
  - `attackIntervalSec` *(number)*：攻击间隔秒数。
  - `artwork` *(string, 可选)*：敌方专用贴图路径；不填时沿用 OC 的 `artwork`。

| 模板 | `params` 示例 | 规则 |
| --- | --- | --- |
| `producer` | `{"produceAmount":25,"produceIntervalSec":8}` | 两项均为正数。部署后等待完整周期才产出第一份资源。 |
| `shooter` | `{"damage":20,"attackIntervalSec":1.7,"projectileSpeed":420}` | 三项均为正数。弹速单位为逻辑像素/秒，弹道向右命中同行首个目标。 |
| `blocker` | `{}` | 用形态的 `maxHp` 提供阻挡，无主动技能。 |

所有守方都能阻挡。卡牌通过 `ocId:formId` 共享冷却。部署立即扣费，主动撤回返还实付费用的一半并向下取整，撤回不重置冷却。被击倒无退款。当前没有已注册的 Hook。

---

## 2. 装备配置 (`data/equipment/*.json`)

- `id` *(string, 必填)*：装备永久 ID。
- `name` *(string, 必填)*：装备名称。
- `armorHp` *(number, > 0)*：装备提供的额外护甲耐久（超额伤害会穿透作用于本体）。
- `speedMultiplier` *(number, > 0)*：穿戴时的移速倍率（破甲后立即移除）。
- `attackMultiplier` *(number, > 0)*：穿戴时的攻击倍率（破甲后立即移除）。
- `overlayColor` *(string, 必填)*：占位与挂件区分色。
- `icon` *(string, 可选)*：挂件相对路径（如 `./assets/equipment/bucket.png`）。
- `breakRewardResource` *(number, >= 0, 可选)*：首次破甲时掉落的额外资源。破甲时立即移除全部装备倍率，剩余伤害落到本体。守卫清行不触发破甲。

---

## 3. 关卡配置 (`data/levels/*.json`)

- `id` *(string, 必填)*：关卡永久 ID。
- `name` *(string, 必填)*：关卡名称。
- `rows` *(number, 默认 5)*、`cols` *(number, 默认 9)*：棋盘行列数。
- `startingResource` *(number)*：初始金币数，单位为 GP。
- `activeLanes` 可选，填写开放行号，至少一行且互不重复，省略时全部开放。守卫、部署和出怪使用同一组行号。未开放行连成裸土地。
- `cards` 可选，按卡槽顺序列出 1～8 个不同的 `ocId:formId`，省略时允许全部卡。关卡加载时检查引用，实战只允许部署本关的卡。
- `skyDrop` 可选，示例为 `{"firstSec":4,"intervalSec":5.5,"amount":25}`。首次出现时间和间隔均为正秒数，每次掉落的 GP 数量为正整数。首先按种子选择开放行和列，若该行上方是泥地，金币落在泥地，避免遮挡可用格。同一位置已有金币时会顺延检查空列。省略此项则没有定时金币。旧字段 `ambientGainPerSec` 仅兼容 0，正值在加载时会报错。
- `waves` *(array)*：每项生成一个复制体。按时间升序执行，同一 Tick 按文件顺序生成。关卡可参考 [level_01_test.json](../data/levels/level_01_test.json)。
  - `timeSec` 为从开局算起的非负秒数，0 表示开局即出现。
  - `lane` 为从 0 开始的行号，当前庭院 0～4 从上到下。
  - `prototypeId` 必须指向一个 OC 的复制体原型。
  - `equipmentId` 仅填写一件已有装备的 ID，裸装省略此字段。
  - `majorWave` *(boolean, 可选)*：标记该条出场记录是否为一大波的起始节点。首关仅标记第 3 名（末波起始），后续关卡可标记多面旗；未标记的旧关自动按末条出场时间推进进度，不显示大波旗帜。

时间按每秒 30 Tick 向上取整。暂停可部署和撤回，计时和拾取冻结。进度条与末波预警、配乐共用 `majorWave` 时间节点，按模拟 Tick 平滑推进，与敌人数、掉血和击退无关；末波开始后停留在收尾位置，胜利才走满。战斗没有自然收入。定时、产费和破甲产生的金币可在飞行中或落地后通过鼠标划过或点击收集，判定半径为 46 个逻辑像素。落地 9 秒后消失，过期或结束时未拾取的金币不入账。每个开放行的守卫能清空一次该行当前敌人，再次失守即失败。所有波次已出现且没有存活敌人时获胜。

玩家入口为 [庭院初巡](../data/levels/level_01_test.json)。[五路回归测试](../data/levels/regression_0b.json) 供 F3 验证旧模板、装备和占位兜底，测试胜利不写入通关记录。
