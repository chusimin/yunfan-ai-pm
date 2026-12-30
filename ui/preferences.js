'use strict';
let returning = 'home';
function renderSettings() {
  P = F = null;
  document.body.className = 'reading';
  document.title = '模型与 Skill 设置 · 云帆';
  $('#app').innerHTML =
    `<main class="prefs"><aside><div class="prefsBrand">${AI} 云帆 AI PM</div>${go(I('left') + '返回工作区', returning, 'ghost')}<div class="group">本机设置</div>${B(I('settings') + '模型与 Agent', 'prefsTab:model', 'ghost active') + B(I('spark') + 'Skill 管理', 'prefsTab:skills', 'ghost')}<p>个人配置 · 仅此设备</p></aside>
 <div class="prefsMain"><section id="model">
 <h1>模型与 Agent</h1><p>写文档、改文档和回答问题都用这里填的模型。可以连接 DeepSeek，或者其他兼容 Chat Completions 的服务。</p>
 <div class="prefRow"><div>${AI} <strong>启用模型对话</strong><p>关闭后助手不能写和改，你仍然可以自己写、看和导出文档。</p></div><input aria-label="启用模型对话" type="checkbox" id="enabled" ${config.enabled ? 'checked' : ''}></div>
 <div class="prefInputs">${input('服务地址 · Base URL', 'apiBase', config.base, 'https://api.deepseek.com') + input('模型 ID', 'modelId', config.model, '模型名称')}</div>
 <p>填到 API 根路径，应用会追加 /chat/completions。本机服务可用 http://localhost:端口/v1。</p>
 ${input('API Key', 'apiSecret', '', config.hasKey ? '已加密保存 · 留空沿用' : '本机免密服务可留空', 'type="password" autocomplete="off"')}
 ${config.hasKey ? '<label class="radioRow"><input id="clearKey" type="checkbox">清除已保存的密钥</label>' : ''}
 <p>改动服务地址后需要重新填写密钥。测试只发送一句连通性指令，可能消耗模型额度。</p>
 <div class="prefPanel"><strong>发送给模型的内容</strong><p>每次写或改文档，会把这个项目里的这些内容发给上面填的服务：你说过的话、项目记忆、正在写的文档和 PRD，以及上传资料里和这次内容相关的段落。上传的文件在本机读取，录音在本机转成文字，原文件不会发出去。不会发送其他项目的内容。</p></div>
 <div class="flex">${B('保存配置', 'prefsSave', 'primary') + B('测试连接', 'prefsTest', 'secondary')}<span id="response" role="status"></span></div>
 </section><section id="skills" hidden><h1>Skill 管理</h1><p>这里的方法用在旧版的立项、功能设计等步骤里。写 PRD 和其他文档用的是内置的写法，不受这里的开关影响。</p>
 <div id="routing"></div><div class="prefPanel"><strong>接入自定义 Skill</strong><p>启用后可自动匹配，同时补充绑定的业务步骤。每个步骤限一份。选择包含 name 和 description 的 SKILL.md。导入后请先查看内容，再启用。不会执行脚本或读取关联文件。</p>
 <div class="flex"><select id="route" aria-label="绑定步骤">${config.catalog.map((x) => `<option value="${x.name}">${E(x.description)}</option>`).join('')}</select>${B(I('plus') + '导入 Skill', 'prefsImport', 'primary')}</div></div>
 <div id="imports"></div><h3>内置方法 · ${config.catalog.length}</h3>${config.catalog.map((x, i) => item(I('file'), x.description, x.name, 'prefsCore:' + i)).join('')}</section></div></main>`;
  renderImports();
}
function renderImports() {
  const auto = config.autoSkills !== false;
  $('#routing').innerHTML =
    `<div class="prefRow"><div class="grow"><strong>自动选用 Skill</strong><p>${auto ? '每轮通常多一次意图判断。按需加载方法，最多串联两项。' : '当前只按页面步骤加载方法。'}</p></div>${B(auto ? '已开启 · 关闭' : '开启自动选用', 'prefsAuto', auto ? 'secondary' : 'primary')}</div>
  <h3>专业方法</h3>${config.methods
    .map((m) => {
      const active = !config.disabledMethods?.includes(m.name);
      return `<div class="prefRow"><div class="grow"><strong>${E(m.title)}</strong>　${tag(m.origin)}<p>${E(m.description)}<br>${E(m.name)}</p></div>${B(active ? '停用' : '启用', 'prefsMethod:' + m.name, active ? 'ghost' : 'secondary')}</div>`;
    })
    .join('')}`;
  $('#imports').innerHTML = config.skills
    .map(
      (x, i) =>
        `<div class="prefRow"><div class="grow wrap"><strong>${E(x.name)}</strong>　${tag(x.enabled ? '已启用' : '已停用', x.enabled ? 'green' : '')}<p>${E(x.route)} · ${E(x.description)}</p></div>${B('查看', 'prefsView:' + i, 'ghost') + B(x.enabled ? '停用' : '启用', 'prefsToggle:' + i, 'secondary') + B('移除', 'prefsRemove:' + i, 'ghost')}</div>`,
    )
    .join('');
}
async function preferences(cmd, el) {
  const [op, key] = cmd.split(':'),
    index = Number(key);
  if (op === 'prefsMember')
    return modal(
      '添加本地成员',
      input('姓名', 'memberName') + input('角色', 'memberRole'),
      '添加',
      'prefsAdd',
    );
  if (op === 'prefsAdd') {
    let name = val('memberName'),
      role = val('memberRole') || '成员';
    if (![name, role].every((x) => /^[\p{L}\d ._-]{1,24}$/u.test(x)) || people.includes(name))
      return toast('请使用不重复的姓名，姓名和角色限 24 字以内');
    people.push(name);
    roles.push(role);
    save();
    return teamDialog(false);
  }
  if (op === 'prefsTab') {
    for (const node of $$('.prefs section')) node.hidden = node.id !== key;
    for (const b of $$('[data-do^="prefsTab"]')) b.classList.toggle('active', b === el);
    $('.prefsMain').scrollTop = 0;
    return;
  }
  if (['prefsView', 'prefsCore'].includes(op)) {
    const x = (op === 'prefsCore' ? config.catalog : config.skills)[index];
    return modal(x.name, '<div class="pre wrap">' + E(x.content) + '</div>');
  }
  if (op === 'prefsRemove')
    return modal(
      '移除已导入的 Skill？',
      '<p>仅移除应用内副本，原文件会保留。</p>',
      '移除',
      'prefsDrop:' + index,
    );
  const action = {
    prefsAuto: 'auto',
    prefsMethod: 'method',
    prefsSave: 'save',
    prefsTest: 'test',
    prefsImport: 'import',
    prefsToggle: 'toggle',
    prefsDrop: 'remove',
  }[op];
  const setting = action === 'save' || action === 'test',
    status = $('#response');
  if (setting) status.textContent = action === 'save' ? '保存中…' : '正在测试…';
  const data = setting
    ? {
        base: val('apiBase'),
        model: val('modelId'),
        key: val('apiSecret'),
        clear: $('#clearKey')?.checked,
        enabled: $('#enabled').checked,
      }
    : { route: val('route'), index, name: key };
  el.disabled = true;
  const r = await window.yunfan.configure({ action, ...data });
  el.disabled = false;
  if (r.config) config = r.config;
  if (v !== 'settings' || r.cancelled) return;
  if (r.error) {
    if (setting) status.textContent = r.error;
    else toast(r.error);
    return;
  }
  if (action === 'test') {
    status.textContent = '连接成功。点击保存后生效。';
    return;
  }
  if (action === 'save') {
    renderSettings();
    return toast('配置已保存');
  }
  hide();
  renderImports();
  toast(action === 'import' ? '已导入，请审阅后启用' : 'Skill 已更新');
}
