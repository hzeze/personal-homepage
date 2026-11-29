# 个人主页（纯前端 + GitHub Gist 同步）

一个可以在线编辑的个人主页：访客打开链接只能查看；你本人通过 URL 令牌进入编辑模式，修改保存后写入 GitHub Gist，所有访客刷新即可看到最新内容。全程无自建后端、无数据库，可直接部署到 GitHub Pages / Vercel。

## 文件结构

```
index.html    页面结构
style.css     样式（设计系统）
storage.js    数据层：Gist 读写、Token 管理、本地缓存
render.js     视图层：按 JSON 渲染页面 / 收集编辑结果
main.js       入口：判断编辑模式、加载数据、绑定事件
```

## 快速开始

### 1. 创建 Gist

1. 打开 [gist.github.com](https://gist.github.com)，新建一个 **公开** Gist；
2. 文件名填 `data.json`，内容粘贴下面的初始数据（保存后可在页面里随意改）：

```json
{
  "name": "你的名字",
  "bio": "一句话简介",
  "avatar": "",
  "links": [
    { "name": "GitHub", "url": "https://github.com/xxx" }
  ],
  "timeline": [
    { "time": "2023 — 至今", "title": "职位 / 阶段", "org": "机构", "note": "一句备注" }
  ],
  "works": [
    { "name": "作品名称", "desc": "一句话介绍", "url": "https://example.com" }
  ],
  "sections": [
    { "title": "关于我", "content": "正文内容..." }
  ]
}
```

3. 创建后看地址栏，最后一段就是 **GIST_ID**：
   `https://gist.github.com/你的用户名/a1b2c3d4e5` 里的 `a1b2c3d4e5`。

> `timeline`、`works` 都可以省略；缺少的字段按空数组处理，对应区块在只读页面上自动隐藏。

### 2. 配置 EDIT_TOKEN 和 GIST_ID

打开 `storage.js`，改顶部配置区：

```js
var CONFIG = {
  GIST_ID: '你的GIST_ID',
  GIST_USER: '你的GitHub用户名',
  EDIT_TOKEN: '你自己定一串够长的随机字符',
  DATA_FILE: 'data.json'
};
```

`GIST_USER` 是读取的兜底通道用的：匿名 Gist API 每个 IP 每小时只有 60 次额度，被限流时页面会自动改走 raw CDN 读取。

EDIT_TOKEN 建议 20 位以上随机字符，例如用浏览器控制台生成：

```js
Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)
```

### 3. 部署到 GitHub Pages

1. 新建一个仓库，把这 6 个文件提交上去（仓库可以公开也可以私有，公开即可直接用 Pages）；
2. 仓库 **Settings → Pages**：Source 选 `main` 分支、`/ (root)`，保存；
3. 等一两分钟，访问 `https://你的用户名.github.io/仓库名/` 即可。

Vercel 同理：导入仓库，框架预设选 *Other*，直接部署，不需要任何构建命令。

### 4. 首次进入编辑模式（存 gh_token）

1. 生成一个 GitHub Token：[github.com/settings/tokens](https://github.com/settings/tokens)。
   建议用 **Fine-grained token**，只给 Gist 所在账号的 Gists 读写权限（Classic token 勾选 `gist` 这一项即可）；
2. 打开你的主页并带上令牌：`https://你的域名/index.html?edit=你的EDIT_TOKEN`
   （进入后地址栏会自动清掉参数）；
3. 按 `F12` 打开控制台，执行一次（token 只存你自己浏览器，绝不出现在源码里）：

```js
localStorage.setItem('gh_token', '你的token')
```

4. 刷新页面，编辑模式底部会出现工具栏：**保存到 Gist / 导出 JSON / 导入 JSON / 退出编辑**。

## 日常使用

- **编辑**：进入编辑模式后，名字、简介、履历、作品、区块标题和正文都可以直接点击修改；链接、经历、作品和区块可以增删。
- **头像**：编辑模式下点头像即可上传，本地图片转 Base64 存进 data.json（超过 500KB 自动用 canvas 压缩）。
- **保存**：点「保存到 Gist」写入云端，访客刷新即可看到；断网时可先「导出 JSON」备份。
- **恢复**：「导入 JSON」可把本地备份覆盖回来（导入后记得再点一次保存）。

## 权限与安全说明

- **EDIT_TOKEN**（URL 令牌）：进入编辑模式的"钥匙"。它出现在 URL 里，别随手分享带令牌的链接；即使泄露，对方没有 gh_token 也写不了 Gist。想换令牌直接改 `storage.js` 里的值并重新部署。
- **GITHUB_TOKEN**（gh_token）：真正写入 Gist 的凭证，只存你自己浏览器的 localStorage，源码和页面上都不会出现。
- **保存双重校验**：必须「编辑模式」且「localStorage 里存在 gh_token」才会发起写入请求。
- 页面所有用户输入渲染前都做了转义，防止 XSS。

## 常见错误对照

| 提示 | 原因与处理 |
| --- | --- |
| Token 无效或已过期（401） | 重新生成 token，控制台重新执行 `localStorage.setItem(...)` 后刷新 |
| 被 GitHub 拒绝（403） | token 没有 gist 写权限，或请求太频繁，稍后再试 |
| 找不到这个 Gist（404） | `storage.js` 里的 GIST_ID 写错了 |
| 连不上 GitHub | 网络问题，页面会自动回退显示本地缓存 |
