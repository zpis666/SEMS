# tests/evidence

各测试脚本的**原始证据**输出目录，按 `{线}/{yyyyMMdd-HHmmss}/` 分层（`api/`、`security/`、`nginx/`），本目录除本说明外全部 gitignore。

- 接口/安全证据：每个用例一个 JSON（`timestamp`、`request`、`response`、`assertions[]`），令牌与口令已打码；`summary.json` 汇总用例数、通过数、端点覆盖数。
- 提交入库的精选结果在 `文档/测试附件/<日期>/<线>/`，由各线结果 README 引用。
- 复跑方法见 `tests/README.md`。
