import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const CONTENT_PATH = path.join(ROOT, 'content.md');

const GROUPS = {
  core: { label: '知识总览', color: '#7569de' },
  java: { label: 'Java 后端', color: '#d39a43' },
  frontend: { label: '前端表单', color: '#3b9fc0' },
  mobile: { label: '移动端', color: '#9c6ade' },
  workflow: { label: '业务实现', color: '#3e9d79' },
  reference: { label: '常用资料', color: '#c36d94' },
  guard: { label: '开发注意事项', color: '#d86576' },
};

const SECTION_META = {
  '浪潮低代码常用代码与使用心得': {
    id: 'home', parent: null, type: 'root', group: 'core', short: '浪潮低代码',
    tags: ['IGix', '低代码', 'EDP'],
    summary: '收录 IGix / 浪潮低代码开发中的 LCP 数据访问、BEF 视图扩展、前端表单交互与常见调试模式，共 52 段可复用代码。',
  },
  '常用资料': {
    id: 'resources', parent: 'home', type: 'hub', group: 'reference', short: '常用资料',
    tags: ['官方文档', '开发常用操作', '数据赋值'],
    summary: '官方开发文档与后端工程数据赋值示例入口，覆盖帮助事件、值监听、弹窗回调等高频操作。',
  },
  '行政人员与基础数据元数据': {
    id: 'emp-org', parent: 'resources', type: 'note', group: 'reference', short: '行政人员与组织',
    tags: ['bfemployee', 'bfemployeesysuser', 'bfadminorganization', '基础数据', 'SQL'],
    summary: '用 SQL 从系统用户反查行政人员与直属组织，并记录基础数据里人员 / 行政组织（含 Hlp）的元数据 ID 与环境差异。',
  },
  '业务实现记录': {
    id: 'workflow', parent: 'home', type: 'hub', group: 'workflow', short: '业务实现记录',
    tags: ['工作流', '业务场景', '实践记录'],
    summary: '按业务场景沉淀的实现路径，目前包含工作流审批意见回写表单、工作流驳回 / 终止流程实例与审批状态取值判断。',
  },
  '工作流结束后将审批意见写入表单': {
    id: 'workflow-approval', parent: 'workflow', type: 'note', group: 'workflow', short: '审批意见回写',
    tags: ['工作流', 'VO 操作', '远程调用', 'save()'],
    summary: '工作流结束节点通过远程调用代理构件触发 VO 操作，更新表单字段并调用 save() 持久化审批意见。',
  },
  '工作流驳回：终止流程实例': {
    id: 'workflow-abort', parent: 'workflow', type: 'note', group: 'workflow', short: '工作流驳回',
    tags: ['RuntimeExecutionService', 'abortProcInst', 'RpcClassHolder', 'caf-rpc-client', 'wf-runtime-api', '驳回'],
    summary: '终止流程实例的核心配置与调用：引入 caf-rpc-client / wf-runtime-api 依赖，RpcClassHolder 取 RuntimeExecutionService 后调 abortProcInst(procInstId, reason)。',
  },
  '审批状态（BillStatus）取值与判断': {
    id: 'bill-status', parent: 'workflow', type: 'note', group: 'workflow', short: '审批状态取值',
    tags: ['BillStatus', 'BillState', 'BillStateEnum', 'IUdtData', '审批状态'],
    summary: 'BillStatus 为 UDT，cast IUdtData 后取子字段 BillState（不拼 _ID），转字符串与 BillStateEnum.toString() 比较；含 Billing / SubmitApproval / Approved / ApprovalNotPassed 四个取值。',
  },
  'Java 代码': {
    id: 'java', parent: 'home', type: 'hub', group: 'java', short: 'Java 代码',
    tags: ['BEF', 'LCP', 'VO Action', '站内信', 'Java'],
    summary: '面向 BEF 服务端的 LCP、VO Action、Data Mapping、默认值、站内信及原生 SQL 代码合集。',
  },
  'LCP 数据访问基础': {
    id: 'lcp-basics', parent: 'java', type: 'note', group: 'java', short: 'LCP 数据访问',
    tags: ['LCP', 'IStandardLcp', 'EntityFilter', 'AssociationInfo', 'IUdtData', '会话上下文'],
    summary: 'LCP 的查询、会话信息、主表/关联字段、子表、EntityFilter 与 ModifyChangeDetail 保存的完整基础用法。',
  },
  '关联字段取值（三种写法）': {
    id: 'association-read', parent: 'lcp-basics', type: 'note', group: 'java', short: '关联字段取值',
    tags: ['AssoInfoBase', 'AssociationInfo', 'IValuesContainer', '关联字段', '_Code'],
    summary: '关联字段取值可强转 AssoInfoBase / AssociationInfo / IValuesContainer：ID 取字段 Code 本身，关联带出的业务字段取「字段Code_业务字段」，外层先判空。',
  },
  'UDT 业务对象字段取值（优先写法）': {
    id: 'udt-read', parent: 'lcp-basics', type: 'note', group: 'java', short: 'UDT 业务对象取值',
    tags: ['IUdtData', 'UDT', '字段 Code', '空值判断'],
    summary: 'UDT 业务对象字段取值 cast IUdtData，内外都用字段 Code 且不拼 _ID，外层先判空；关联字段不走 IUdtData。',
  },
  '子表取值与赋值': {
    id: 'child-table', parent: 'java', type: 'note', group: 'java', short: '子表取值赋值',
    tags: ['getChilds()', 'IEntityDataCollection', '子表', 'setItem()'],
    summary: '通过 getChilds() 读取 IEntityDataCollection，区分行 ID 与字段值，并避免把子表行错误地作为独立根对象提交。',
  },
  '发送站内信': {
    id: 'site-message', parent: 'java', type: 'hub', group: 'java', short: '发送站内信',
    tags: ['ICommonMessageService', 'CAFMessage', 'MessageCenter', '站内信', '消息中心'],
    summary: '通过 ICommonMessageService.sendMessage(CAFMessage) 发送平台站内信：依赖、最小写法与 CAFMessage 关键字段。',
  },
  '接收人来源': {
    id: 'site-message-receivers', parent: 'site-message', type: 'note', group: 'java', short: '站内信接收人',
    tags: ['PositionManager', 'UserPositionManager', '岗位人员', '人员 ID', '异常处理'],
    summary: '站内信接收人的三种来源：当前登录用户、单据指定人员字段、按岗位查询用户，以及发送时机与异常处理注意事项。',
  },
  '视图查询数据': {
    id: 'view-query', parent: 'java', type: 'hub', group: 'java', short: '视图查询数据',
    tags: ['BFF', 'VO 查询', 'Data Mapping'],
    summary: 'VO 查询链路的两个核心扩展点：构造查询结果与查询后 Data Mapping。',
  },
  '查询时：构造查询结果': {
    id: 'query-construct', parent: 'view-query', type: 'note', group: 'java', short: '构造查询结果',
    tags: ['AbstractQueryAction', 'QueryContext', 'QueryDataMapping'],
    summary: '继承 AbstractQueryAction，在查询阶段组装 ProjectInfoQueryDataMapping，字段名需与数据 Mapping 配置保持一致。',
  },
  '查询后：数据 Mapping': {
    id: 'query-mapping', parent: 'view-query', type: 'note', group: 'java', short: '数据 Mapping',
    tags: ['DataMappingAction', 'DataMapperContext', '字段映射'],
    summary: '继承 DataMappingAction，将查询结果按目标实体结构与字段映射回写到 VO 数据集合。',
  },
  '查询后处理': {
    id: 'after-query', parent: 'java', type: 'hub', group: 'java', short: '查询后处理',
    tags: ['AfterQueryAction', 'AfterRetrieveAction', '扩展点'],
    summary: '视图查询和单据检索完成后的结果增强：补充关联数据、筛选子表、回填展示字段。',
  },
  '视图查询后': {
    id: 'after-view', parent: 'after-query', type: 'note', group: 'java', short: '视图查询后',
    tags: ['AfterQueryAction', 'QueryContext', '结果加工'],
    summary: '继承 AfterQueryAction，在视图查询完成后遍历结果集，补充额外字段或做二次加工。',
  },
  '检索数据后': {
    id: 'after-retrieve', parent: 'after-query', type: 'note', group: 'java', short: '检索数据后',
    tags: ['AfterRetrieveAction', 'RetrieveContext', '关联查询', '子表回填'],
    summary: '继承 AfterRetrieveAction，在单据检索后读取子表与关联信息，并回填页面所需字段。',
  },
  '新增数据前：设置默认值': {
    id: 'before-default', parent: 'java', type: 'note', group: 'java', short: '新增默认值',
    tags: ['BeforeRetrieveDefaultAction', 'VoDefaultValue', 'AssociationInfo'],
    summary: '继承 BeforeRetrieveDefaultAction，在打开新增表单时获取当前组织、查询默认业务数据并通过 AssociationInfo 写入默认值。',
  },
  '定时任务构件、远程调用代理构件': {
    id: 'task-proxy', parent: 'java', type: 'note', group: 'workflow', short: '定时任务 / 远程调用',
    tags: ['IBefSessionManager', 'ILcpFactory', '跨实体', '定时任务'],
    summary: '在定时任务或远程调用代理构件中手动创建 BEF Session，跨业务实体查询、更新并保存数据，最后关闭会话。',
  },
  'JPA 原生 SQL 查询': {
    id: 'jpa', parent: 'java', type: 'note', group: 'java', short: 'JPA 原生 SQL',
    tags: ['EntityManager', 'Native SQL', 'JpaTransaction', '事务'],
    summary: '当 LCP / EntityFilter 难以表达复杂 SQL 时，通过 EntityManager 执行原生更新，并显式处理 JpaTransaction 的提交与回滚。',
  },
  '前端表单代码': {
    id: 'frontend', parent: 'home', type: 'hub', group: 'frontend', short: '前端表单代码',
    tags: ['Farris Vue', 'TypeScript', 'DataGrid', 'ViewModel'],
    summary: 'Farris Vue / IGix 表单常用脚本：弹窗生命周期、校验提交、帮助事件、DataGrid、列模板与请求回填。',
  },
  '弹窗关闭前保存并刷新列表': {
    id: 'modal-close', parent: 'frontend', type: 'note', group: 'frontend', short: '弹窗关闭保存',
    tags: ['modalBeforeClose', 'closeType', 'Promise<boolean>', '刷新列表'],
    summary: '在 modalBeforeClose 中根据 closeType/action 判断关闭意图：取消直接刷新列表，保存成功后再刷新，异常返回 false。',
  },
  '表单验证、保存并提交': {
    id: 'validation', parent: 'frontend', type: 'note', group: 'frontend', short: '验证保存提交',
    tags: ['ValidationService', 'validateAll', 'Save1', 'submitWithBizDefKey1'],
    summary: '串联 ValidationService.validateAll、Save1 与 submitWithBizDefKey1，并给出自定义保存的 Promise 封装。',
  },
  '配置自定义字段超链接': {
    id: 'custom-link', parent: 'frontend', type: 'note', group: 'frontend', short: '自定义超链接',
    tags: ['列模板', 'EVENTPARAM', 'datagrid', '@click'],
    summary: '在列模板中通过 @click 调用表格组件方法，用 {EVENTPARAM~/id} 传参实现邮件重发或虚拟字段超链接。',
  },
  '打开弹窗': {
    id: 'open-modal', parent: 'frontend', type: 'hub', group: 'frontend', short: '打开弹窗',
    tags: ['dialogService', 'openModal', 'modalParams'],
    summary: '弹窗打开、参数传递与接收的统一入口。',
  },
  '打开弹窗并传递参数': {
    id: 'pass-params', parent: 'open-modal', type: 'note', group: 'frontend', short: '弹窗传参',
    tags: ['dialogService.openModal', 'modalParams', 'openForm'],
    summary: '调用 dialogService.openModal，将当前行 ID 与 action 作为 modalParams 传入弹窗。',
  },
  '弹窗接收参数': {
    id: 'receive-params', parent: 'open-modal', type: 'note', group: 'frontend', short: '弹窗接收参数',
    tags: ['uiStore', 'getValueByPath', 'rowId'],
    summary: '在弹窗初始化事件中通过 uiStore.getValueByPath(\'/rowId\') 读取打开弹窗时传入的参数。',
  },
  '帮助前事件传参': {
    id: 'help-before', parent: 'frontend', type: 'note', group: 'frontend', short: '帮助前传参',
    tags: ['帮助前事件', 'customData.value', 'getEventParams', '过滤条件'],
    summary: '在帮助前事件中读取当前表单字段，通过 payload.customData.value 统一传入帮助过滤条件，并返回 true 允许继续打开。',
  },
  '帮助前事件获取事件参数': {
    id: 'help-event-params', parent: 'frontend', type: 'note', group: 'frontend', short: '帮助前事件参数',
    tags: ['帮助前事件', 'eventParams', 'context.eventParams', 'UI 事件', '移动端', '非移动端'],
    summary: '通过 this.context.eventParams 获取 UI 事件传递过来的数据，移动端和非移动端的帮助前事件通用，业务字段一般在 eventParams.payload 下。',
  },
  '获取表单状态': {
    id: 'form-state', parent: 'frontend', type: 'note', group: 'frontend', short: '获取表单状态',
    tags: ['stateMachine', 'canSave', 'ViewModel', 'Filter1'],
    summary: '从弹窗 ViewModel 的 stateMachine 读取 canSave，在不可保存时直接刷新列表并关闭弹窗。',
  },
  '可编辑列表赋值': {
    id: 'editable-list', parent: 'frontend', type: 'note', group: 'frontend', short: '可编辑列表赋值',
    tags: ['entityStore', 'setValueByPath', '可编辑列表'],
    summary: '通过 entityStore.setValueByPath 按 /[id]/字段路径 给可编辑列表行赋查询结果。',
  },
  '解析 URL 审批参数': {
    id: 'url-params', parent: 'frontend', type: 'note', group: 'frontend', short: 'URL 审批参数',
    tags: ['URLSearchParams', '审批参数', 'uiStore', 'rootLoad1'],
    summary: '使用 URL + URLSearchParams 读取审批参数并写入 uiStore，同时保留旧环境的字符串解析方案。',
  },
  '变更历史按钮': {
    id: 'change-history', parent: 'frontend', type: 'note', group: 'frontend', short: '变更历史按钮',
    tags: ['ChgdrListUiService', 'showDialog', '变更历史'],
    summary: '调用 ChgdrListUiService.showDialog 打开指定业务实体的变更历史弹窗。',
  },
  'DataGrid 选中行': {
    id: 'datagrid-select', parent: 'frontend', type: 'note', group: 'frontend', short: 'DataGrid 选中行',
    tags: ['DataGrid', '选中行', 'uiStore', '批量操作'],
    summary: '在 DataGrid 选中行事件中读取勾选状态，把选中行 ID 拼接写入字段，以配合批量操作。',
  },
  '标题模板': {
    id: 'title-template', parent: 'frontend', type: 'note', group: 'frontend', short: '标题模板',
    tags: ['标题模板', 'billState', '状态徽标', 'HTML 模板'],
    summary: '用 HTML 模板拼装表单标题、申请编号和随 billState 联动的状态徽标。',
  },
  '附件大小': {
    id: 'attachment-size', parent: 'frontend', type: 'note', group: 'frontend', short: '附件大小',
    tags: ['列格式化', 'KB', '附件'],
    summary: '列格式化函数，将字节值转为保留两位小数的 KB 文本，并兼容 0 与空值。',
  },
  '列模板样式': {
    id: 'column-template', parent: 'frontend', type: 'note', group: 'frontend', short: '列模板样式',
    tags: ['列模板', 'badge', 'billState', '状态样式'],
    summary: '根据 billStatus.billState 渲染草稿、审批中、通过、驳回等不同语义色的徽标。',
  },
  '前端发送请求': {
    id: 'frontend-request', parent: 'frontend', type: 'note', group: 'frontend', short: '前端发送请求',
    tags: ['BefRepository', 'RequestInfoUtil', 'apiProxy', 'REST API'],
    summary: '基于 BefRepository 构建 RequestInfo，通过 apiProxy.request 调用平台运行时 REST API。',
  },
  '子表单元格编辑后查询并回填数据': {
    id: 'child-backfill', parent: 'frontend', type: 'note', group: 'frontend', short: '子表查询回填',
    tags: ['datagridOnEndEditCell', '子表', '用户查询', 'setValueByPath'],
    summary: '单元格结束编辑后按 userAccount 查询用户信息：命中当前申请人时本地回填，否则请求接口并批量写入子表行字段。',
  },
  '表单宽度与标签宽度': {
    id: 'form-style', parent: 'frontend', type: 'note', group: 'frontend', short: '表单宽度标签',
    tags: ['CSS', 'f-section-form', 'farris-form', 'col-form-label'],
    summary: '通过 CSS 让表单区域占满容器宽度，并把行内表单标签统一为 10rem，避免标签换行和字段错位。',
  },
  '移动端代码': {
    id: 'mobile', parent: 'home', type: 'hub', group: 'mobile', short: '移动端代码',
    tags: ['Farris Mobile', '移动端', 'TypeScript', 'ViewModel'],
    summary: 'IGix / Farris Mobile 移动端表单开发脚本：包含 ToastService 轻提示服务、移动端发起请求、常用上下文对象与表单变量服务。',
  },
  '轻提示（Toast）服务': {
    id: 'toast-service', parent: 'mobile', type: 'note', group: 'mobile', short: '轻提示服务',
    tags: ['ToastService', 'mobile-command-services', 'showLoading', '移动端', '轻提示'],
    summary: '移动端通过 getService 取 ToastService，按类型调用 info / success / warning / error / showLoading 弹出轻提示，加载提示需主动关闭。',
  },
  '移动端发起请求': {
    id: 'mobile-request', parent: 'mobile', type: 'note', group: 'mobile', short: '移动端发起请求',
    tags: ['BeActionService', 'beActionService', 'invokeAction', 'befRepository', 'apiProxy', 'bindingData', '跨业务对象', '移动端'],
    summary: '移动端发起请求分两种：外部 API 先 getService 取 BeActionService，再调 invokeAction；跨业务对象先用 viewModelContext.bindingData 取当前表单数据，再用 befRepository.apiProxy.request 调 API URI。',
  },
  '移动端常用上下文对象': {
    id: 'mobile-context', parent: 'mobile', type: 'note', group: 'mobile', short: '移动端上下文对象',
    tags: ['viewModelContext', 'bindingData', 'uiState', 'stateMachine', 'getViewModelContextById', '移动端'],
    summary: '移动端通过 this.viewModelContext 获取绑定数据 bindingData、变量对象 uiState、状态机 stateMachine，并可用 getViewModelContextById 按组件 ID 取视图上下文。',
  },
  '表单变量（VoVariableService）': {
    id: 'mobile-variable', parent: 'mobile', type: 'note', group: 'mobile', short: '移动端表单变量',
    tags: ['VoVariableService', 'getValue', 'setValue', 'mobile-command-services', '表单变量', '移动端'],
    summary: '移动端通过 getService 取 VoVariableService，调用 getValue 读取表单变量、setValue 为表单变量赋值，变量名与设计器中的变量标识一致。',
  },
  '开发注意事项': {
    id: 'guard', parent: 'home', type: 'guard', group: 'guard', short: '开发注意事项',
    tags: ['元数据', 'Mapping', '回调', '事务', '开发规范'],
    summary: '跨前后端开发时必须遵守的元数据、关联字段、Mapping、弹窗回调与事务处理注意事项。',
  },
};

const SEMANTIC_EDGES = [
  ['lcp-basics', 'child-table', 'getChilds()'],
  ['child-table', 'after-retrieve', '子表回填'],
  ['query-construct', 'query-mapping', '字段映射'],
  ['query-mapping', 'after-view', '查询结果'],
  ['view-query', 'after-query', '查询链路'],
  ['after-query', 'before-default', 'VO 扩展点'],
  ['task-proxy', 'lcp-basics', '跨实体 LCP'],
  ['site-message', 'task-proxy', '定时任务触发通知'],
  ['site-message-receivers', 'lcp-basics', '单据字段与关联信息'],
  ['workflow-approval', 'task-proxy', '远程调用代理'],
  ['workflow-abort', 'workflow-approval', '审批流前后置处理'],
  ['bill-status', 'workflow-abort', '终止流程前判状态'],
  ['bill-status', 'udt-read', 'IUdtData 取值'],
  ['guard', 'workflow-abort', '终止流程顺序'],
  ['jpa', 'after-retrieve', '复杂查询'],
  ['modal-close', 'form-state', 'canSave'],
  ['validation', 'modal-close', '保存并关闭'],
  ['open-modal', 'modal-close', '弹窗生命周期'],
  ['open-modal', 'help-before', '选择弹窗'],
  ['pass-params', 'receive-params', 'modalParams'],
  ['url-params', 'pass-params', '参数解析'],
  ['custom-link', 'datagrid-select', '列事件'],
  ['datagrid-select', 'child-backfill', '行编辑'],
  ['frontend-request', 'child-backfill', 'apiProxy'],
  ['mobile-request', 'toast-service', '请求结果提示'],
  ['child-table', 'child-backfill', '子表字段'],
  ['title-template', 'column-template', '状态徽标'],
  ['column-template', 'attachment-size', '列格式化'],
  ['resources', 'lcp-basics', '开发常用操作'],
  ['resources', 'workflow-approval', '后端赋值示例'],
  ['guard', 'lcp-basics', '元数据约束'],
  ['guard', 'child-table', '子表边界'],
  ['guard', 'modal-close', '回调返回值'],
  ['guard', 'jpa', '事务处理'],
  ['guard', 'workflow-approval', '关键参数'],
  ['jpa', 'task-proxy', '批处理'],
  ['before-default', 'lcp-basics', 'EntityFilter'],
  ['association-read', 'before-default', 'AssociationInfo 赋值'],
  ['association-read', 'udt-read', '关联值与 UDT 值'],
  ['emp-org', 'before-default', '当前组织默认值'],  ['after-view', 'lcp-basics', 'VO Action'],
  ['receive-params', 'form-state', '弹窗初始化'],
  ['help-before', 'receive-params', '弹窗参数'],
  ['help-before', 'help-event-params', '事件参数'],
  ['mobile-request', 'mobile-context', 'bindingData'],
  ['mobile-context', 'mobile-variable', '页面变量'],
];

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function parseFrontmatter(source) {
  const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) return { data: { tags: [] }, bodyOffset: 0 };
  const data = { tags: [] };
  let readingTags = false;
  for (const line of match[1].split(/\r?\n/)) {
    const tagMatch = line.match(/^\s+-\s+(.+)$/);
    if (readingTags && tagMatch) {
      data.tags.push(tagMatch[1].trim());
      continue;
    }
    const pair = line.match(/^([\w-]+):\s*(.*)$/);
    if (!pair) continue;
    readingTags = pair[1] === 'tags';
    if (!readingTags) data[pair[1]] = pair[2].trim();
  }
  return { data, bodyOffset: match[0].length };
}

function highlightCode(code, lang) {
  const tokenRe = /(\/\*[\s\S]*?\*\/|\/\/[^\n]*|<!--[\s\S]*?-->|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|<\/?[A-Za-z][\w:-]*|@[A-Za-z_]\w*|\b(?:public|private|protected|class|interface|extends|implements|new|return|if|else|for|while|try|catch|finally|throw|throws|import|package|void|boolean|int|long|double|float|char|byte|short|final|static|abstract|override|this|super|null|true|false|const|let|var|function|async|await|typeof|instanceof|as|any|string|number|Promise|readonly|export|default)\b|\b\d+(?:\.\d+)?\b)/g;
  let output = '';
  let cursor = 0;
  for (const match of code.matchAll(tokenRe)) {
    const index = match.index ?? 0;
    const token = match[0];
    output += escapeHtml(code.slice(cursor, index));
    let cls = 'tok-keyword';
    if (token.startsWith('//') || token.startsWith('/*') || token.startsWith('<!--')) cls = 'tok-comment';
    else if (/^["'`]/.test(token)) cls = 'tok-string';
    else if (token.startsWith('@')) cls = 'tok-annotation';
    else if (/^<\/?/.test(token)) cls = 'tok-tag';
    else if (/^\d/.test(token)) cls = 'tok-number';
    output += `<span class="${cls}">${escapeHtml(token)}</span>`;
    cursor = index + token.length;
  }
  output += escapeHtml(code.slice(cursor));
  return output;
}

const LANG_LABELS = {
  java: 'Java',
  typescript: 'TypeScript',
  ts: 'TypeScript',
  tsx: 'TSX',
  html: 'HTML',
  xml: 'XML',
  text: 'Text',
};

function renderCodeBlock(code, lang) {
  const safeLang = escapeHtml((lang || 'text').toLowerCase());
  const label = LANG_LABELS[safeLang] || safeLang.toUpperCase();
  return `<div class="code-block" data-lang="${safeLang}">
  <div class="code-toolbar">
    <span class="code-lang"><i></i>${escapeHtml(label)}</span>
    <button class="copy-code" type="button" aria-label="复制代码">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 8h11v11H8z"></path><path d="M5 16H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h11a1 1 0 0 1 1 1v1"></path></svg>
      <span>复制</span>
    </button>
  </div>
  <pre><code class="language-${safeLang}">${highlightCode(code, safeLang)}</code></pre>
</div>`;
}

function renderInline(raw) {
  const codeSpans = [];
  let text = String(raw).replace(/`([^`]+)`/g, (_, code) => {
    const token = `\u0000CODE${codeSpans.length}\u0000`;
    codeSpans.push(`<code>${escapeHtml(code)}</code>`);
    return token;
  });
  text = escapeHtml(text);
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, label, href) => {
    return `<a href="${href}" target="_blank" rel="noopener noreferrer">${label}<span class="external-mark" aria-hidden="true">↗</span></a>`;
  });
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/(^|[\s（(])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  return text.replace(/\u0000CODE(\d+)\u0000/g, (_, index) => codeSpans[Number(index)]);
}

function isBlockStart(line) {
  return /^(```|#{1,6}\s|>\s?|[-*+]\s+|\d+\.\s+|---+\s*$|\*\*\*+\s*$|___+\s*$)/.test(line);
}

function parseList(lines, start, titleToId, options) {
  const first = lines[start].match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
  const baseIndent = first[1].length;
  const ordered = /^\d+\./.test(first[2]);
  const tag = ordered ? 'ol' : 'ul';
  let html = `<${tag} class="doc-list">`;
  let index = start;
  let itemOpen = false;

  while (index < lines.length) {
    const match = lines[index].match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
    if (!match) break;
    const indent = match[1].length;
    if (indent < baseIndent) break;
    if (indent > baseIndent) {
      if (!itemOpen) {
        html += '<li>';
        itemOpen = true;
      }
      const nested = parseList(lines, index, titleToId, options);
      html += nested.html;
      index = nested.next;
      continue;
    }
    if (itemOpen) html += '</li>';
    html += `<li>${renderInline(match[3])}`;
    itemOpen = true;
    index += 1;
  }
  if (itemOpen) html += '</li>';
  html += `</${tag}>`;
  return { html, next: index };
}

function renderMarkdown(markdown, { titleToId, withHeadingIds = false } = {}) {
  const lines = String(markdown).replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index += 1;
      continue;
    }

    if (/^```/.test(line)) {
      const lang = line.slice(3).trim();
      const codeLines = [];
      index += 1;
      while (index < lines.length && !/^```\s*$/.test(lines[index])) {
        codeLines.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      blocks.push(renderCodeBlock(codeLines.join('\n'), lang));
      continue;
    }

    if (/^#{1,6}\s*$/.test(line)) {
      index += 1;
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      const level = heading[1].length;
      const title = heading[2].trim();
      if (withHeadingIds) {
        const id = titleToId.get(title) || `heading-${index}`;
        blocks.push(`<h${level} id="section-${id}" class="doc-heading doc-h${level}">${renderInline(title)}<a class="heading-anchor" href="#section-${id}" aria-label="章节链接">#</a></h${level}>`);
      } else {
        blocks.push(`<h${level}>${renderInline(title)}</h${level}>`);
      }
      index += 1;
      continue;
    }

    if (/^(?:---|\*\*\*|___)\s*$/.test(line)) {
      blocks.push('<hr class="doc-hr">');
      index += 1;
      continue;
    }

    if (/^>\s?/.test(line)) {
      const quoteLines = [];
      while (index < lines.length && /^>\s?/.test(lines[index])) {
        quoteLines.push(lines[index].replace(/^>\s?/, ''));
        index += 1;
      }
      blocks.push(`<blockquote class="doc-callout"><span class="callout-mark" aria-hidden="true">✦</span><div>${quoteLines.map((item) => `<p>${renderInline(item)}</p>`).join('')}</div></blockquote>`);
      continue;
    }

    if (/^(\s*)([-*+]|\d+\.)\s+/.test(line)) {
      const list = parseList(lines, index, titleToId, { withHeadingIds });
      blocks.push(list.html);
      index = list.next;
      continue;
    }

    const paragraphLines = [line.trim()];
    index += 1;
    while (index < lines.length && lines[index].trim() && !isBlockStart(lines[index])) {
      paragraphLines.push(lines[index].trim());
      index += 1;
    }
    blocks.push(`<p>${paragraphLines.map(renderInline).join('<br>')}</p>`);
  }

  return blocks.join('\n');
}

function parseSections(markdown, bodyOffset) {
  const bodyLines = markdown.slice(bodyOffset).replace(/\r\n/g, '\n').split('\n');
  const sections = [];
  let current = null;

  bodyLines.forEach((line, index) => {
    const emptyHeading = /^#{1,6}\s*$/.test(line);
    if (emptyHeading) return;
    const heading = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      current = {
        title: heading[2].trim(),
        level: heading[1].length,
        line: index + 1,
        rawLines: [],
      };
      sections.push(current);
      return;
    }
    if (current) current.rawLines.push(line);
  });

  return sections;
}

function countCode(rawLines) {
  let inFence = false;
  let codeCount = 0;
  let codeLines = 0;
  let language = '';
  const languages = new Set();
  for (const line of rawLines) {
    if (/^```/.test(line)) {
      if (!inFence) {
        inFence = true;
        codeCount += 1;
        language = line.slice(3).trim().toLowerCase() || 'text';
        languages.add(language);
      } else {
        inFence = false;
      }
      continue;
    }
    if (inFence && line.trim()) codeLines += 1;
  }
  return { codeCount, codeLines, languages: [...languages] };
}

function buildData(markdown) {
  const { data: frontmatter, bodyOffset } = parseFrontmatter(markdown);
  const rawSections = parseSections(markdown, bodyOffset);
  const nodes = [];
  const nodeByTitle = new Map();

  for (const section of rawSections) {
    const meta = SECTION_META[section.title];
    if (!meta) throw new Error(`缺少章节元数据：${section.title}`);
    const rawBody = section.rawLines.join('\n').trim();
    const counts = countCode(section.rawLines);
    const node = {
      id: meta.id,
      title: section.title,
      shortTitle: meta.short,
      level: section.level,
      line: section.line,
      parent: meta.parent,
      type: meta.type,
      group: meta.group,
      tags: meta.tags,
      summary: meta.summary,
      codeCount: counts.codeCount,
      codeLines: counts.codeLines,
      languages: counts.languages,
      contentHtml: renderMarkdown(rawBody),
      plainText: rawBody.replace(/```[\s\S]*?```/g, ' ').replace(/[#>*`\-\[\]()]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 800),
      searchText: `${section.title} ${meta.short} ${meta.summary} ${meta.tags.join(' ')} ${rawBody}`.toLowerCase(),
    };
    nodes.push(node);
    nodeByTitle.set(section.title, node);
  }

  const titleToId = new Map(nodes.map((node) => [node.title, node.id]));
  const rootNode = nodes.find((node) => node.parent === null);
  if (!rootNode) throw new Error('找不到根节点');

  const docLines = [];
  let passedRoot = false;
  for (const line of markdown.slice(bodyOffset).replace(/\r\n/g, '\n').split('\n')) {
    if (!passedRoot) {
      if (/^#\s+/.test(line)) passedRoot = true;
      continue;
    }
    if (/^#{1,6}\s*$/.test(line)) continue;
    docLines.push(line);
  }
  const docHtml = renderMarkdown(docLines.join('\n'), { titleToId, withHeadingIds: true });

  const edges = [];
  for (const node of nodes) {
    if (node.parent) {
      edges.push({ source: node.parent, target: node.id, type: 'hierarchy', label: '包含' });
    }
  }
  for (const [source, target, label] of SEMANTIC_EDGES) {
    if (!nodes.some((node) => node.id === source) || !nodes.some((node) => node.id === target)) {
      throw new Error(`无效关联：${source} -> ${target}`);
    }
    edges.push({ source, target, type: 'relation', label });
  }

  const childrenMap = new Map(nodes.map((node) => [node.id, []]));
  const neighborsMap = new Map(nodes.map((node) => [node.id, []]));
  for (const edge of edges) {
    childrenMap.get(edge.source).push({ id: edge.target, label: edge.label, type: edge.type });
    neighborsMap.get(edge.source).push({ id: edge.target, label: edge.label, type: edge.type, direction: 'out' });
    neighborsMap.get(edge.target).push({ id: edge.source, label: edge.label, type: edge.type, direction: 'in' });
    if (edge.type === 'hierarchy') {
      childrenMap.get(edge.target).push({ id: edge.source, label: edge.label, type: 'parent', direction: 'in' });
      neighborsMap.get(edge.target).push({ id: edge.source, label: '上级', type: 'parent', direction: 'in' });
    }
  }

  const aggregate = (id, seen = new Set()) => {
    if (seen.has(id)) return { codeCount: 0, codeLines: 0 };
    seen.add(id);
    const node = nodes.find((item) => item.id === id);
    let codeCount = node.codeCount;
    let codeLines = node.codeLines;
    for (const child of childrenMap.get(id)) {
      if (child.type === 'hierarchy') {
        const totals = aggregate(child.id, seen);
        codeCount += totals.codeCount;
        codeLines += totals.codeLines;
      }
    }
    return { codeCount, codeLines };
  };

  for (const node of nodes) {
    const totals = aggregate(node.id);
    node.totalCodeCount = totals.codeCount;
    node.totalCodeLines = totals.codeLines;
    node.children = childrenMap.get(node.id).filter((item) => item.type === 'hierarchy');
    node.related = neighborsMap.get(node.id).filter((item) => item.type !== 'hierarchy');
  }

  const groupCounts = Object.fromEntries(Object.keys(GROUPS).map((group) => [group, nodes.filter((node) => node.group === group).length]));
  const order = new Map(nodes.map((node, index) => [node.id, index]));
  const bodyCharacterCount = markdown.slice(bodyOffset).replace(/\s+/g, '').length;
  const totalCodeBlocks = nodes.reduce((sum, node) => sum + node.codeCount, 0);
  const totalCodeLines = nodes.reduce((sum, node) => sum + node.codeLines, 0);

  return {
    meta: {
      title: frontmatter.title || rootNode.title,
      subtitle: frontmatter.subtitle || rootNode.summary,
      tags: frontmatter.tags?.length ? frontmatter.tags : rootNode.tags,
      date: frontmatter.date || '',
      nodeCount: nodes.length,
      edgeCount: edges.length,
      hierarchyCount: edges.filter((edge) => edge.type === 'hierarchy').length,
      relationCount: edges.filter((edge) => edge.type === 'relation').length,
      codeBlockCount: totalCodeBlocks,
      codeLineCount: totalCodeLines,
      readingMinutes: Math.max(1, Math.ceil(bodyCharacterCount / 500)),
      groupCounts,
    },
    groups: GROUPS,
    nodes,
    edges,
    order: Object.fromEntries(order),
    docHtml,
    toc: nodes.filter((node) => node.parent !== null).map((node) => ({ id: node.id, title: node.title, level: node.level, group: node.group })),
  };
}

async function main() {
  const markdown = await readFile(CONTENT_PATH, 'utf8');
  const data = buildData(markdown);

  await rm(DIST, { recursive: true, force: true });
  await mkdir(DIST, { recursive: true });
  await cp(path.join(ROOT, 'src'), path.join(DIST, 'src'), { recursive: true });
  await cp(path.join(ROOT, 'index.html'), path.join(DIST, 'index.html'));
  await cp(path.join(ROOT, '.nojekyll'), path.join(DIST, '.nojekyll'));
  await writeFile(path.join(DIST, 'data.js'), `window.KG_DATA = ${JSON.stringify(data, null, 2)};\n`, 'utf8');
  await writeFile(path.join(DIST, 'build-info.json'), `${JSON.stringify({ builtAt: new Date().toISOString(), ...data.meta }, null, 2)}\n`, 'utf8');

  console.log(`Built ${data.meta.nodeCount} nodes, ${data.meta.edgeCount} edges, ${data.meta.codeBlockCount} code blocks -> dist/`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
