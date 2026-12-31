# ScheduleKit

在 WordPress 前台选取已有元素，运营人员可在「活動排程」中设置多版位活动。默认界面为繁体中文。需要 WordPress 6.3+、PHP 8.0+、可用的 REST API 和支持现代 JavaScript 的浏览器。

## 下载与更新

**[下载最新带版本号的 WordPress 安装包](https://github.com/nicocart/ScheduleKit/releases/latest)** · [固定下载链接](https://github.com/nicocart/ScheduleKit/releases/latest/download/schedulekit.zip) · [历史版本](https://github.com/nicocart/ScheduleKit/releases)

手动安装建议从版本页下载带版本号的文件，例如 `schedulekit-1.0.0-rc.3.zip`。固定链接的 `schedulekit.zip` 内容完全相同，供 RC2 自动更新及长期链接使用。只需安装一份。

首个正式版发布前，仓库首页的 Latest 指向最新候选版。正式版发布后，后续候选版会标为 Pre-release，保留正式版下载入口。请使用上方安装包，GitHub 自动生成的 Source code 压缩包包含开发文件。

首次安装或从 1.0.0-rc.1 升级时，需要在 WordPress 后台手动上传一次。旧版用户选择替换当前版本即可保留版位和排程。自 RC2 起，启用插件后，WordPress 会在常规更新检查时向 GitHub 查询新版，无需令牌。可在「插件 → 已安装的插件」点击更新或启用自动更新。服务器需能访问 api.github.com、github.com 和 GitHub 发布附件的下载域名。安装前自动核对 GitHub 返回的 SHA-256。

候选版可更新到更高版本的 RC 或正式版。安装正式版后只接收正式版。更新前端脚本后仍需按下文刷新页面缓存。

## 安装与首次配置

1. 在测试站的「插件 → 安装插件 → 上传插件」上传发布 ZIP 并启用。使用具备 `manage_options` 的账号。选择器和预览要求前台与后台同源，且网站允许同源 iframe。
2. 在「設定 → 一般」确认网站时区。插件将输入转换成 UTC 时间戳。已保存的活动不随站点时区设置移动。
3. 在「活動排程 → 系統設定」复制本站排程接口地址。按下方说明检查缓存，刷新现有 HTML 一次，确保页面已经包含插件脚本。
4. 在「版位管理 → 新增版位」填写目标页、设备与范围，打开选择器。用「正常互動」展开菜单，再切回「點選模式」。点击目标，按需上移到链接或下移到图片。检查匹配数、允许替换的字段和原始素材，确认后储存。
5. 在「活動管理 → 新增活動」填写起止时间，勾选版位并从媒体库选图。勾选允许替换链接的版位时，链接留空会使用活动预设链接。文字、链接和显隐可独立使用。点击「預覽活動」检查尚未保存的内容，确认后「儲存並排程」。
6. 若需重绑，进入「版位管理 → 檢測與編輯」。用同一条版位记录重新选取可保留关联。变更可替换字段后，应检查已关联的素材是否仍然适用。

**从 RC2 升级**　如果 Elementor 版位仅使用 `.attachment-full`、`.elementor-button` 或 `.elementor-button-text` 等通用类名，RC3 会跳过替换。请在原版位的「檢測與編輯」中重新点选目标组件并保存，已有活动关联会保留。新选择器会包含组件标识，例如 `.elementor-element-a8be716 img`。已有准确定位的版位无需重绑。

## 展示规则

- 生效区间为 `开始 <= 当前时间 < 结束`。同一版位优先级较高者生效，同级取编号较大的活动。高优先级结束后会重新计算其余活动。草稿和暂停项不参与公开排程。
- 手机宽度小于 768 px，平板为 768–1024 px，电脑从 1025 px 开始。主题自定义断点需要在测试站校对。页面类型依赖主题标准的 `body_class()`。
- 替换链接需要元素本身、所在父级或唯一子级已有链接。文字定位要求有唯一可替换的文本节点，保留图标和嵌套结构。遇到多个文本节点时，直接选取文案所在的子元素。选择器没有唯一匹配、标签不符或图片加载失败时跳过替换。
- 默认恢复当前页面原有的属性、内联样式和文案。选择「指定預設素材」可配置无活动时的常规素材。绑定时记录的图片和尺寸仅供编辑参考。
- 预览在已登录的后台页面内执行。模拟时间不会写入公共页面、Cookie 或公开接口。新上传的 WordPress 媒体文件本身仍是可通过原始 URL 访问的公开文件。

## 缓存与更新

- 正常缓存首页、普通页面、样式和图片。按 [FlyingPress 延迟执行文档](https://docs.flyingpress.com/en/articles/11406701-delay-all-javascript) 将 `schedulekit-engine` 和 `scheduleKitEndpoint` 排除于交互后加载，检查脚本和接口变量都能在首次打开时执行。
- 在 [Cloudflare Cache Rules](https://developers.cloudflare.com/cache/how-to/cache-rules/settings/) 对「系統設定」中的接口使用 Bypass cache。常规固定链接下为 `/wp-json/schedulekit/v1/live`，普通链接下检查 `rest_route=/schedulekit/v1/live` 查询参数。保留后台与登录态的缓存排除。接口必须允许匿名 POST，并返回 `Cache-Control: private, no-store`。
- 编辑后将私有版位和活动编译成一条不自动加载的 WordPress option。每次排程请求仍会启动 WordPress，读取预生成数据，返回服务器时间、下个时间节点、当前生效素材和匹配规则。公开响应不包含活动名称、备注、草稿或未来素材。
- 初始加载一次，跨时间边界、重新获得焦点或恢复可见时校验，平时每 60 秒更新。暂停后新访问会立即看到最新结果，已打开页面等待下一次校验。网络延迟和后台标签页节流会影响切换速度。请求失败时恢复原页面。无需 WP-Cron 或活动节点清缓存。
- 安装、更新前端代码、修改原始页面或停用插件后刷新相应页面缓存。停用后保留后台数据，原始 Elementor 页面不会被写入。

## 上线前验收

在测试站使用真实首页、菜单与手机布局。以匿名窗口预热 HTML，分别记录 FlyingPress 缓存证据和 Cloudflare 的 `CF-Cache-Status: HIT`，同时确认排程 POST 没有命中缓存。浏览器停留跨越开始和结束，在两端核对图片、链接和恢复。再检查暂停、失败图片、重复元素、重新绑定与停用后清缓存。真实双层 HIT、主题懒加载、首屏重复下载和布局偏移需要在目标环境验证。

当前范围以 v1.0 为主。尚未提供活动落地页的服务端访问控制、WoodMart 专用适配、独立运营角色、日历与操作日志。前端替换可能发生原图下载和短暂闪图。

## 发布流程

每次推送 `main` 时，GitHub Actions 会运行测试并打包。要发布更新，在推送前提高 `schedulekit.php` 文件头的 `Version`，格式为 `1.0.0-rc.3` 或 `1.0.0`。工作流自动创建对应的 `v` 标签和 Release，并附上 `schedulekit-<版本号>.zip`、`schedulekit.zip` 与 `checksums.txt`。相同版本只生成 Actions 构建产物，保留原发布包。

## 本地回归

- `php tests/schedule.php` 检查站点时区、边界、优先级、草稿与暂停、预设素材及公开字段。
- `php tests/updates.php` 检查发布渠道、更新包地址、完整性校验和其他插件隔离。
- 在已提供 Playwright 和 Chromium 的环境执行 `node --test tests/engine.cjs`，验证 DOM 替换、移动断点、重复匹配、类型变更、动态插入和恢复。测试工具不随插件发布。
