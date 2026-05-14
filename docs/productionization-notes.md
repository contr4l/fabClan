# 生产化重构说明

## 当前数据层

API 已经从内存状态切换到 SQLite 持久化。默认数据库文件为 `data/fabclan.sqlite`，可通过 `FABCLAN_DB_PATH` 指向其他本地路径。

当前仓储入口位于 `apps/api/src/repositories/index.ts`，接口位于 `apps/api/src/repositories/types.ts`。路由和业务状态管理只面向 `GameRepository`，不直接依赖 SQLite 细节。

## SQLite 表

- `players`：玩家状态、基地、资源、编队、护盾和人口恢复状态。
- `base_snapshots`：战斗开始时锁定的基地快照。
- `attack_sessions`：战斗会话和提交流程状态。
- `battle_reports`：战斗结算报告。
- `resource_ledger`：资源增减流水。
- `campaign_clears`：战役首通记录。

目前表内以 JSON 存储完整领域对象，同时额外保留玩家、战斗、模式、时间等查询索引字段。这样可以先稳定接口和业务流程，后续迁移 PostgreSQL 时再逐步把高频查询字段范式化。

## PostgreSQL 迁移边界

后续迁移建议新增 `PostgresGameRepository`，实现同一个 `GameRepository` 接口，并接入已有的 `FABCLAN_DB_DRIVER` 选择入口：

- `FABCLAN_DB_DRIVER=sqlite`
- `FABCLAN_DB_DRIVER=postgres`
- `DATABASE_URL=postgres://...`

迁移时优先保持 API route、shared schema、sim 输入输出不变，只替换仓储实现和迁移脚本。
