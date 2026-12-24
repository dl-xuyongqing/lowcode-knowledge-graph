---
title: 浪潮低代码常用代码与使用心得
tags:
  - igix
  - 低代码
  - EDP
subtitle: 浪潮低代码常用代码与使用心得，用于提升开发效率
date: 2026-04-10 14:30:30
---

# 浪潮低代码常用代码与使用心得

> 本文记录 IGix / 浪潮低代码开发中常用的后端 Java 代码、前端表单代码和调试方法。示例中的业务实体配置 ID、字段名、弹窗 ID、命令名称和服务名称需要按实际项目替换。

## 常用资料

- [开发常用操作](https://open.inspures.com/doc/#/doc/md/iGIX%2FiGIX_2506%2Fdevelop%2Flowcode-dev%2FFAQ%2FCommon-Dev%2F%E5%BC%80%E5%8F%91%E5%B8%B8%E7%94%A8%E6%93%8D%E4%BD%9CFarris-Vue.md)
  - 帮助后事件
  - 注册值监听变化
  - 前端请求后端
  - 打开弹窗
  - 弹窗关闭前回调
  - 弹窗点击事件确认
- [后端工程数据赋值示例](https://open.inspures.com/doc/#/doc/md/iGIX%2FiGIX_2506%2Fdevelop%2Flowcode-dev%2Fdemo-example%2Fview-object-development%2F%E5%90%8E%E7%AB%AF%E5%B7%A5%E7%A8%8B%E6%95%B0%E6%8D%AE%E8%B5%8B%E5%80%BC%E7%A4%BA%E4%BE%8B.md)

### 行政人员与基础数据元数据

从系统用户反查行政人员、直属组织，直接查库即可（平台内置表，字段名以实际版本为准）：

```sql
-- 1. 用户 ID → 行政人员 ID
select parentid from bfemployeesysuser where sysuser = '用户ID';

-- 2. 行政人员基本信息（一个用户可能关联多条，如兼职/多岗）
select id, name_chs from bfemployee
where id in (select parentid from bfemployeesysuser where sysuser = '用户ID');

-- 3. 行政人员的直属组织 ID
select organization from bfemployee where id = '行政人员ID';

-- 4. 直属组织名称
select name_chs from bfadminorganization where id = '组织ID';
```

基础数据里「人员 / 行政组织」的元数据 ID：

- 行政组织：`2f63f53b-a2e3-4d90-85dd-b2c9c6e58cbd`
- Hlp行政组织：`389f052c-a0f4-479e-8add-02ff751da0dd`
- 人员：`86a5b2b2-e03a-492f-93a8-ae7efccfd65c`
- Hlp人员：`069e39f7-7569-436a-8181-8c8d9d77e638`

- 基础数据 ID 与环境相关，换库 / 换环境要按基础数据表重新查，不要硬编码跨环境使用。
- 用户到行政人员是一对多，`in` 查询会返回多行，取单条时要明确用哪个组织。

## 业务实现记录

### 工作流结束后将审批意见写入表单

操作流程：

1. 在 VO 中新增视图对象操作。
2. 新增内部服务。
3. 新增远程调用代理构件。
4. 在流程设计中添加活动构件，并选择远程调用代理构件。
5. 在远程调用中更新表单字段，最后调用 `save()` 保存数据。

### 工作流驳回：终止流程实例

驳回、撤销、作废或删除已提交审批的单据前，必须先终止流程实例。平台能力来自 `RuntimeExecutionService`（RPC 服务，通过 `RpcClassHolder` 获取），工作流配置文件 `pom.xml` 中需要引入以下两个依赖：

```xml
<!--RPC调用-->
<dependency>
    <groupId>io.iec.edp</groupId>
    <artifactId>caf-rpc-client</artifactId>
    <version>0.3.4</version>
</dependency>
<!--工作流服务-->
<dependency>
    <groupId>com.inspur.edp</groupId>
    <artifactId>wf-runtime-api</artifactId>
    <version>1.4.0</version>
</dependency>
```

- `caf-rpc-client`：提供 `RpcClassHolder`，用来获取平台 RPC 服务实例。
- `wf-runtime-api`：提供 `RuntimeExecutionService`，包含 `abortProcInst` / `completeWorkItem` 等方法。

核心调用与关键包引用：

```java
import com.inspur.edp.wf.runtime.api.RuntimeExecutionService;
import io.iec.edp.caf.commons.utils.SpringBeanUtils;
import io.iec.edp.caf.rpc.client.RpcClassHolder;

// procInstId 必填，abortReason 可空
RuntimeExecutionService runtimeExecutionService =
        SpringBeanUtils.getBean(RpcClassHolder.class).getRpcClass(RuntimeExecutionService.class);
runtimeExecutionService.abortProcInst(procInstId, "驳回原因");
```

- `abortProcInst(procInstId, reason)` 终止流程实例；`completeWorkItem(procInstId)` 只是办结当前工作项。
- 调用顺序：先终止流程，再 `delete` / `modify`，最后 `save()`；已终止的流程实例重复调用会报错，需先判状态。

### 审批状态（BillStatus）取值与判断

`BillStatus` 是 UDT，外层 cast `IUdtData` 后取子字段 `BillState`（不拼 `_ID`）。取出的值可能是枚举也可能是字符串，统一转成字符串与 `BillStateEnum.xxx.toString()` 比较；外层、内层都要判空，避免 NPE：

```java
IUdtData billStatus = (IUdtData) entityData.getValue("BillStatus");
Object billState = billStatus == null ? null : billStatus.getValue("BillState");
boolean isSubmitApproval = BillStateEnum.SubmitApproval.toString()
        .equals(billState == null ? null : billState.toString());
```

- `BillStateEnum` 取值：`Billing`（制单）、`SubmitApproval`（提交审批）、`Approved`（审批通过）、`ApprovalNotPassed`（审批不通过）。
- 审批状态用于分支判断，例如提交审批状态下才允许终止流程、审批通过后才回写业务数据。

---

# Java 代码

## LCP 数据访问基础

具体可调用方法以父类和当前项目实际提供的 API 为准。

```java
import com.inspur.edp.bef.core.LcpUtil;
import com.inspur.edp.bef.api.lcp.IStandardLcp;
import com.inspur.edp.bef.engine.entity.AssociationInfo;
import com.inspur.edp.cef.entity.changeset.ModifyChangeDetail;
import com.inspur.edp.cef.entity.entity.IEntityData;
import com.inspur.edp.cef.entity.entity.IEntityDataCollection;
import com.inspur.edp.cef.entity.condition.*;
import io.iec.edp.caf.boot.context.CAFContext;

import java.util.Optional;

public class VoAction {
    public void execute(String dataId, String comment) {
        // 获取操作 BE 节点
        IStandardLcp standardLcp = LcpUtil.getLcp(
                "com.inspur.gs.szzxqyy.ywxtktsp.ywxtktsp.ywxtktsp.back.BusinessApplicat"
        );

        // 根据 ID 查询单条数据
        IEntityData entityData = standardLcp.retrieve(dataId).getData();

        // 获取当前登录用户信息
        String userId = CAFContext.current.getCurrentSession().getUserId();
        String userCode = CAFContext.current.getCurrentSession().getUserCode();
        String userName = CAFContext.current.getCurrentSession().getUserName();
        String orgId = CAFContext.current.getCurrentSession().getSysOrgId();
        String orgCode = CAFContext.current.getCurrentSession().getSysOrgCode();
        String orgName = CAFContext.current.getCurrentSession().getSysOrgName();

        // 获取主表字段值
        String unitId = entityData.getValue("UnitId").toString();

        // 获取关联字段值：SystemName_AppSysName 是关联字段中保存的业务字段
        String appName = (String) ((AssociationInfo) entityData.getValue("SystemName"))
                .getValue("SystemName_AppSysName");

        // 获取关联字段中的业务字段
        String stationName = Optional.ofNullable(entityData.getValue("StationName"))
                .map(value -> (IValuesContainer) value)
                .map(value -> value.getValue("StationName_Name"))
                .map(value -> (IUdtData) value)
                .map(value -> value.getValue("DFName"))
                .map(Object::toString)
                .orElse("");

        // 获取子表数据：UserItem 为子表名称
        IEntityDataCollection userItemList = entityData.getChilds().get("UserItem");

        // 获取当前查询上下文中的过滤条件
        EntityFilter queryFilter = getQueryContext().getFilter();

        // 定义新的查询条件
        EntityFilter customFilter = new EntityFilter();
        FilterCondition condition = new FilterCondition(
                0,
                "字段名字",
                ExpressCompareType.Equal,
                "值",
                0,
                ExpressRelationType.Empty,
                ExpressValueType.Value
        );
        customFilter.addFilterCondition(condition);

        // 更新字段
        ModifyChangeDetail modifyChangeDetail = new ModifyChangeDetail(dataId);
        modifyChangeDetail.putItem("ApprovalRemark", comment);

        // 保存数据
        standardLcp.modify(modifyChangeDetail);
        standardLcp.save();
    }
}
```

> 关联字段赋值时必须用 `AssociationInfo` 包装；关联字段取值可强转 `AssoInfoBase` / `AssociationInfo` / `IValuesContainer`；UDT 业务对象取值用 `IUdtData`，见下文两节。

### 关联字段取值（三种写法）

关联字段（引用字段）从 `entityData` 取出来后强转成关联容器再取值：**关联数据 ID 用字段 Code 本身**，**关联带出的业务字段用 `字段Code_业务字段`**（如 `BlueSOID_Code`），不要写 `_ID`。

```java
// 1. AssoInfoBase：CEF 层通用关联类型，最常用
import com.inspur.edp.cef.entity.entity.AssoInfoBase;

AssoInfoBase blueInfo = (AssoInfoBase) entityData.getValue("BlueSOID");
String blueInfoId = (String) blueInfo.getValue("BlueSOID");         // 字段本身 = 关联数据 ID
String blueInfoCode = (String) blueInfo.getValue("BlueSOID_Code");  // 关联带出的业务字段
```

```java
// 2. AssociationInfo：commonmodel 引擎的关联类型，赋值也用它
import com.inspur.edp.commonmodel.engine.api.data.AssociationInfo;

AssociationInfo blueInfo = (AssociationInfo) entityData.getValue("BlueSOID");
String blueInfoId = (String) blueInfo.getValue("BlueSOID");
String blueInfoCode = (String) blueInfo.getValue("BlueSOID_Code");
```

```java
// 3. IValuesContainer：不关心具体关联类型时，按值容器取值
import com.inspur.edp.cef.entity.entity.IValuesContainer;

IValuesContainer auditInfo = (IValuesContainer) entityData.getValue("AuditInfo");
String auditInfoValue = auditInfo.getValue("AuditInfo").toString();
String auditInfoCode = auditInfo.getValue("AuditInfo_Code").toString();
```

- 三种强转取到的是同一份关联数据，只是接口层次不同：`AssoInfoBase`（CEF 通用）、`AssociationInfo`（commonmodel 引擎）、`IValuesContainer`（纯值容器）；按项目里能 import 到的类型选一种，不要混着用。
- 外层 `entityData.getValue` 在关联未赋值时返回 `null`，取值前先判空，避免 NPE。
- 关联里再套 UDT 时，先按上述方式取到内层对象，再 cast `IUdtData` 继续往里取。

### UDT 业务对象字段取值（优先写法）

`IUdtData` 只用于 **UDT（自定义业务对象）类型字段**，不能用来取关联字段。读 UDT 内部的值，先 cast `IUdtData`，再用**字段 Code 本身**取值，不要先去取实体上的虚拟列（`_Name`、`_ID` 之类）：

```java
import com.inspur.edp.udt.entity.IUdtData;

// UpdateInfo 是 UDT：外层取 UDT 对象，内层取该对象上的字段，名称都是字段 Code
String createdById = (String) ((IUdtData) entityData.getValue("UpdateInfo")).getValue("CreatedById");
```

- 内外两层都用字段 Code 本身，不要拼 `_ID`。
- 外层 `getValue` 在 UDT 未初始化时返回 `null`，直接链式取值会 NPE，先判空再取：

```java
IUdtData updateInfo = (IUdtData) entityData.getValue("UpdateInfo");
String createdById = updateInfo == null ? null : (String) updateInfo.getValue("CreatedById");
```

- 多级嵌套（UDT 里再套 UDT）按同样方式逐层 cast `IUdtData` 往里取。
- **关联字段（引用字段）不是 UDT，不要用 `IUdtData` 取**：按「关联字段取值（三种写法）」用 `AssoInfoBase` / `AssociationInfo` / `IValuesContainer`；关联里再套 UDT 时，先取到内层对象，再 cast `IUdtData` 继续往里取。

## 子表取值与赋值

子表通过主表数据的 `getChilds()` 获取，key 为元数据中子表节点的 Code，返回 `IEntityDataCollection`，可能为 null。

```java
// 1. 取子表集合，先判空
IEntityData entityData = standardLcp.retrieve(dataId).getData();
IEntityDataCollection userItemList = entityData.getChilds().get("UserItem");
if (userItemList == null || userItemList.isEmpty()) {
    log.error("[业务模块标识] 单据无可处理的子表数据，dataId:{}", dataId);
    return;
}

// 2. 遍历取值：行 ID 用 getID()，字段值用 getValue()
for (IEntityData item : userItemList) {
    String itemId = item.getID();
    String userCode = (String) item.getValue("UserCode");

    // 关联字段取值：包在 AssociationInfo 里，取 字段Code_ID 才是主键
    AssociationInfo userIdInfo = (AssociationInfo) item.getValue("UserId");
    String userId = (String) userIdInfo.getValue("UserId_ID");
}

// 3. 遍历赋值：直接改内存中的子表行，不构建 ModifyChangeDetail
for (IEntityData item : userItemList) {
    item.setValue("TypeNameId", typeNameId);
    item.setValue("NameId", nameId);
}

// 4. 由主单据统一提交，主表与子表变更一次 save
standardLcp.save();
```

按行 ID 放入或替换子表行（常用于查询后补数据、虚拟子表填充）：

```java
IEntityDataCollection monthOutagePlanVirtual =
        yearOutagePlan.getChilds().get("MonthOutagePlanVirtual");

queryMonthOutagePlan(yearOutagePlan.getID()).forEach(monthOutagePlan ->
        monthOutagePlanVirtual.setItem(monthOutagePlan.getID(), monthOutagePlan));
```

子表行不要写成下面这种单独提交的方式：

```java
// 错误：子表记录不归属 LCP 根实体上下文，用子表行 ID 构建 ModifyChangeDetail 无法正确提交
ModifyChangeDetail changeDetail = new ModifyChangeDetail(item.getID());
changeDetail.putItem("TypeNameId", typeNameId);
standardLcp.modify(changeDetail);
```

使用注意：

- 子表 Code、字段 Code 必须与元数据保持一致，`getChilds().get("子表Code")` 取不到时返回 null。
- 子表行 ID 用 `getID()` 获取，不要写成 `getValue("ID")`。
- 子表行赋值只在内存生效，必须由主单据 `save()` 提交；只读取值时不需要 save，也不要单独 save。
- 子表行关联字段同样用 `AssociationInfo` 包装，只 `setValue(字段Code, id)`，不要再写 `字段Code_ID`。
- 子表行筛选直接在遍历中判断字段值，不要用 `EntityFilter` 去查子表。

## 发送站内信

站内信统一走平台消息服务：构造 `CAFMessage` 后调用 `ICommonMessageService.sendMessage()`。依赖：

```xml
<dependency>
    <groupId>com.inspur.edp</groupId>
    <artifactId>svc-message-platform-api</artifactId>
    <version>0.1.5</version>
</dependency>
```

最小可用写法：

```java
import com.inspur.edp.svc.message.platform.api.ICommonMessageService;
import io.iec.edp.caf.commons.utils.SpringBeanUtils;
import io.iec.edp.caf.message.api.CAFMessage;

private ICommonMessageService commonMessageService = SpringBeanUtils.getBean(ICommonMessageService.class);

private void sendSiteMessage(List<String> receiverIds, String subject, String content) {
    if (CollectionUtils.isEmpty(receiverIds)) {
        log.error("[业务模块标识] 站内信无接收人，跳过发送");
        return;
    }
    try {
        CAFMessage cafMessage = new CAFMessage();
        cafMessage.setSendType("MessageCenter");     // 必须：消息中心-业务消息配置-系统站内信
        cafMessage.setReceivers(receiverIds);        // 接收人：人员 ID 列表
        cafMessage.setSubject(subject);
        cafMessage.setMsgText(content);
        commonMessageService.sendMessage(cafMessage);
        log.error("[业务模块标识] 站内信发送成功，主题:{}，接收人数:{}", subject, receiverIds.size());
    } catch (Exception e) {
        // 站内信失败不能影响主业务，不要往上抛
        log.error("[业务模块标识] 站内信发送失败，主题:{}，接收人:{}", subject, receiverIds, e);
    }
}
```

`CAFMessage` 关键字段：

- `setSendType`：必须填 `MessageCenter`，对应消息中心里配好的“系统站内信”；自定义编号需先在消息中心建配置。
- `setReceivers(List<String>)`：接收人人员 ID（`GspUser.ID`），不是工号或姓名。
- `setSubject` / `setMsgText`：主题 / 正文，正文用 `String.format` 或 `MessageFormat.format` 拼业务字段。
- `setSender(String)`：可选，不设置时按当前会话用户；定时任务等无会话场景建议显式指定。

### 接收人来源

1. 当前登录用户：`CAFContext.current.getCurrentSession().getUserId()`。
2. 单据上维护的“指定人员”字段（逗号分隔）：拆分后 trim、去重，解析为空时回退到岗位。
3. 岗位下所有用户：固定“通知岗”这类场景最常用。

按岗位取接收人：

```java
PositionManager positionManager = SpringBeanUtils.getBean(PositionManager.class);
PositionFilter positionFilter = new PositionFilter();
positionFilter.setCode("WY_MessageNotice");          // 岗位编号，按实际替换
PositionPageData positions = positionManager.getPositionsByFilter(positionFilter);
if (positions == null || CollectionUtils.isEmpty(positions.getData())) {
    return Collections.emptyList();
}
String positionId = positions.getData().get(0).getId();

UserPositionManager userPositionManager = SpringBeanUtils.getBean(UserPositionManager.class);
List<User> userList = userPositionManager.getUsersByPositionId(positionId);
return userList.stream()
        .filter(Objects::nonNull)
        .map(User::getId)
        .filter(StringUtils::isNotBlank)
        .distinct()
        .collect(Collectors.toList());
```

岗位相关类的包名：

```java
import io.iec.edp.caf.sysmanager.api.data.position.Position;
import io.iec.edp.caf.sysmanager.api.data.position.PositionFilter;
import io.iec.edp.caf.sysmanager.api.data.position.PositionPageData;
import io.iec.edp.caf.sysmanager.api.data.user.User;
import io.iec.edp.caf.sysmanager.api.manager.position.PositionManager;
import io.iec.edp.caf.sysmanager.api.manager.user.UserPositionManager;
```

使用注意：

- 多组织下同编号岗位可能返回多条，需要全员通知时遍历 `positions.getData()` 逐个取用户再汇总去重，不要只取 `get(0)`。
- 发送时机放在主业务 `modify`/`save` 之后，失败只记日志、不回滚业务。
- 接收人先去重、判空，空列表直接 return，避免平台抛参数异常。
- 从单据关联字段取人员 ID 时按 `AssociationInfo` 取 `字段Code_ID`，不要直接强转字符串。
- 触发位置：按钮类放在 VOAction 的 `execute()` 末尾；业务动作类（发布、下达、审批结束）放到对应 VOAction 或流程活动构件；定时提醒放到定时任务构件里并先 `createSession()`、`finally` 里 `closeCurrentSession()`。
- 日志统一 error 级别并带模块前缀，方便按主题或接收人检索发送记录。

## 视图查询数据

### 查询时：构造查询结果

`ProjectInfoQueryDataMapping` 需要与数据 Mapping 中的字段名称保持一致。

```java
package com.inspur.gs.szzxqyy.ywxtktsp.ywxtktsp.ywxtktsp.front.projectinfo.voactions;

import com.alibaba.fastjson.JSONObject;
import com.inspur.edp.bff.api.manager.context.QueryContext;
import com.inspur.edp.bff.spi.action.query.AbstractQueryAction;
import com.inspur.edp.cef.entity.entity.IEntityData;
import lombok.extern.slf4j.Slf4j;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Slf4j
public class ProjectInfoQueryDataVOAction extends AbstractQueryAction {

    public ProjectInfoQueryDataVOAction(QueryContext context) {
        super(context);
    }

    @Override
    public void execute() {
        List<IEntityData> entityDataList = new ArrayList<>();
        List<JSONObject> dataList = new ArrayList<>();

        // 模拟 HTTP 接口返回的数据，实际使用时替换为业务数据
        dataList.forEach(data -> {
            IEntityData entityData = getContext().createData();

            // 视图定义字段
            entityData.setValue("ID", data.get("id"));
            entityData.setValue("ProjectName", data.get("projectName"));
            entityData.setValue("BuildType", data.get("buildType"));
            entityData.setValue("Filler", data.get("filler"));
            entityData.setValue("Confirmor", data.get("confirmor"));

            entityDataList.add(entityData);
        });

        Map<String, List<IEntityData>> queryResult = new HashMap<>();
        queryResult.put("ProjectInfoQueryDataMapping", entityDataList);
        setResult(queryResult);
    }
}
```

### 查询后：数据 Mapping

```java
package com.inspur.gs.szzxqyy.ywxtktsp.ywxtktsp.ywxtktsp.front.projectinfo.voactions;

import com.inspur.edp.bff.api.manager.context.DataMapperContext;
import com.inspur.edp.bff.spi.action.datamapping.DataMappingAction;
import com.inspur.edp.cef.entity.entity.IEntityData;

import java.util.ArrayList;
import java.util.List;

public class ProjectInfoQueryDataMappingVOAction extends DataMappingAction {

    public ProjectInfoQueryDataMappingVOAction(DataMapperContext context) {
        super(context);
    }

    @Override
    public void execute() {
        List<IEntityData> entityDataList = new ArrayList<>();

        if (getMapContext().getSourceData().containsKey("ProjectInfoQueryDataMapping")) {
            entityDataList = getMapContext().getSourceData().get("ProjectInfoQueryDataMapping");
        }

        getMapContext().setTargetResult(entityDataList);
    }
}
```

## 查询后处理

### 视图查询后

```java
package com.inspur.gs.szzxqyy.itconfig.itconfig.front.department.voactions;

import com.inspur.edp.bff.api.manager.context.QueryContext;
import com.inspur.edp.bff.spi.action.query.AfterQueryAction;
import com.inspur.edp.cef.entity.entity.IEntityData;
import lombok.extern.slf4j.Slf4j;

import java.util.List;

@Slf4j
public class QueryDataAfterVOAction extends AfterQueryAction {

    public QueryDataAfterVOAction(QueryContext context) {
        super(context);
    }

    @Override
    public void execute() {
        // 查询结果数据
        List<IEntityData> orgEntityDataList = this.getQueryContext().getQueryResult();

        // 对查询结果进行补充或转换
        orgEntityDataList.forEach(orgEntity -> {
            orgEntity.setValue("UserIds", userIds);
            orgEntity.setValue("UserCodes", userCodes);
            orgEntity.setValue("UserNames", userNames);
        });

        // 给视图变量赋值
        ICefData variableData = this.getContext().getVariableData();
        variableData.setValue("apprId", apprId);
        variableData.setValue("genPlanOrgL2Id", genPlanOrgL2);
        variableData.setValue("isApprovable", isApprovable);
        variableData.setValue("importGlobalParam", this.importGlobalParam());
        variableData.setValue("billStatus", billStatus);
    }
}
```

### 检索数据后

```java
package com.inspur.gs.szzxqyy.powerplan.yearoutageplan.yearoutageplan.front.yearoutageplanform_frm.voactions;

import com.inspur.edp.bef.api.lcp.IStandardLcp;
import com.inspur.edp.bef.core.LcpUtil;
import com.inspur.edp.bff.api.manager.context.RetrieveContext;
import com.inspur.edp.bff.spi.action.retrieve.AfterRetrieveAction;
import com.inspur.edp.cef.entity.condition.*;
import com.inspur.edp.cef.entity.entity.IEntityData;
import com.inspur.edp.cef.entity.entity.IEntityDataCollection;
import lombok.extern.slf4j.Slf4j;
import org.apache.commons.collections4.CollectionUtils;

import java.util.List;

@Slf4j
public class RetrieveDataAfterVOAction extends AfterRetrieveAction {

    public RetrieveDataAfterVOAction(RetrieveContext context) {
        super(context);
    }

    @Override
    public void execute() {
        List<IEntityData> entityDataList = this.getRetrieveContext().getRetrieveResult();
        log.info("年度停电计划检索后，数据量：{}", entityDataList.size());

        if (CollectionUtils.isEmpty(entityDataList)) {
            return;
        }

        IEntityData yearOutagePlan = entityDataList.get(0);
        IEntityDataCollection monthOutagePlanVirtual =
                yearOutagePlan.getChilds().get("MonthOutagePlanVirtual");

        if (monthOutagePlanVirtual == null) {
            log.warn("未找到子表：MonthOutagePlanVirtual");
            return;
        }

        queryMonthOutagePlan(yearOutagePlan.getID()).forEach(monthOutagePlan -> {
            monthOutagePlanVirtual.setItem(monthOutagePlan.getID(), monthOutagePlan);
        });
    }

    private List<IEntityData> queryMonthOutagePlan(String relYearPlanId) {
        EntityFilter filter = new EntityFilter();

        FilterCondition filterCondition1 = new FilterCondition(
                0,
                "RelYearPlan",
                ExpressCompareType.Equal,
                relYearPlanId,
                0,
                ExpressRelationType.And,
                ExpressValueType.Value
        );

        FilterCondition filterCondition2 = new FilterCondition(
                0,
                "BillStatus",
                ExpressCompareType.Equal,
                "Approved",
                0,
                ExpressRelationType.Empty,
                ExpressValueType.Value
        );

        filter.addFilterCondition(filterCondition1);
        filter.addFilterCondition(filterCondition2);

        IStandardLcp standardLcp = LcpUtil.getLcp(
                "com.inspur.gs.szzxqyy.powerplan.monthoutageplan.monthoutageplan.back.MonthOutagePlan"
        );
        return standardLcp.query(filter);
    }
}
```

## 新增数据前：设置默认值

`BeforeRetrieveDefaultAction` 通常用于打开新增表单时查询并填充默认值。

```java
package com.inspur.gs.szzxqyy.powerplan.yearoutageplan.yearoutageplan.front.yearoutageplanform_frm.voactions;

import com.inspur.edp.bef.api.lcp.IStandardLcp;
import com.inspur.edp.bef.core.LcpUtil;
import com.inspur.edp.bff.api.manager.context.RetrieveDefaultContext;
import com.inspur.edp.bff.entity.defaultvalue.VoDefaultValue;
import com.inspur.edp.bff.spi.action.retrievedefault.BeforeRetrieveDefaultAction;
import com.inspur.edp.cef.entity.condition.*;
import com.inspur.edp.cef.entity.entity.IEntityData;
import com.inspur.edp.commonmodel.engine.api.data.AssociationInfo;
import com.inspur.gs.szzxqyy.powerplan.yearoutageplan.yearoutageplan.front.iapi.GenPlanOrgServiceProxy;
import io.iec.edp.caf.boot.context.CAFContext;
import lombok.extern.slf4j.Slf4j;
import org.apache.commons.collections4.CollectionUtils;

import java.util.List;

@Slf4j
public class NewAddDataBeforeVOAction extends BeforeRetrieveDefaultAction {

    public NewAddDataBeforeVOAction(RetrieveDefaultContext context) {
        super(context);
    }

    @Override
    public void execute() {
        log.info("新增前查询默认值");

        // 系统组织 ID
        String sysOrgId = CAFContext.current.getCurrentSession().getSysOrgId();

        GenPlanOrgServiceProxy genPlanOrgServiceProxy = new GenPlanOrgServiceProxy();
        String orgId = genPlanOrgServiceProxy.queryUserSubsidiary(sysOrgId, "2");
        log.info("系统组织：{}，子分公司：{}", sysOrgId, orgId);

        IStandardLcp standardLcp = LcpUtil.getLcp(
                "com.inspur.gs.szzxqyy.powerplan.genplanorg.genplanorg.back.GenPlanOrg"
        );

        EntityFilter filter = new EntityFilter();
        FilterCondition filterCondition = new FilterCondition(
                0,
                "AdminOrgId_ID",
                ExpressCompareType.Equal,
                orgId,
                0,
                ExpressRelationType.Empty,
                ExpressValueType.Value
        );
        filter.addFilterCondition(filterCondition);

        List<IEntityData> entityDataList = standardLcp.query(filter);
        if (CollectionUtils.isEmpty(entityDataList)) {
            return;
        }

        IEntityData entityData = entityDataList.get(0);
        String id = entityData.getID();
        String name = (String) entityData.getValue("Name");

        AssociationInfo domainAssInfo = new AssociationInfo();
        domainAssInfo.setValue("GenPlanOrgL2", id);
        domainAssInfo.setValue("GenPlanOrgL2_Name", name);

        VoDefaultValue value = new VoDefaultValue();
        value.getDefaultValue().put("GenPlanOrgL2", domainAssInfo);

        this.getRetrieveDefaultContext().setVoDefaultValue(value);
    }
}
```

## 定时任务构件、远程调用代理构件

```java
public void execute() {
        log.error("====中级考试_仓库管理员审批通过后_回写库存_参数信息：单据:{},审批结论：{}，beID:{}", dataId, spjl, beId);
        //创建session
        SpringBeanUtils.getBean(IBefSessionManager.class).createSession();
        try {
            ILcpFactory iLcpFactory = SpringBeanUtils.getBean(ILcpFactory.class);
            //通过beid获取lcp
            String goodsStockConfigId = "com.inspur.gs.demoxyq.storemgrx.goodsstockx.goodsstockx.back.GoodsStockX";//商品库业务实体id
            String saleOrderConfigId = "com.inspur.gs.demoxyq.ordermgrx2603.saleorderx.saleorderx.back.SaleOrderX";//销售订单业务实体id
            IStandardLcp stocklcp = iLcpFactory.createLcp(goodsStockConfigId);
            IStandardLcp orderlcp = iLcpFactory.createLcp(saleOrderConfigId);
            //orderlcp.retrieve(dataId).getData();
            IEntityData orderData = orderlcp.retrieve(dataId).getData();
            String merchantId = ((IValuesContainer) orderData.getValue("Merchant")).getValue("Merchant").toString();
            IEntityDataCollection orderChildData = orderData.getChilds().get("OrderItemX");//销售订单明细字表编号
            for (IEntityData item : orderChildData) {
                String goodsId = ((IValuesContainer) item.getValue("Goods")).getValue("Goods").toString();
                BigDecimal orderNum = new BigDecimal(item.getValue("Quality").toString());
                EntityFilter filer = getFilter(merchantId, goodsId);
                List<IEntityData> stockList = stocklcp.query(filer);
                if (stockList.size() > 0) {
                    String dataid = stockList.get(0).getID();
                    BigDecimal stockNum = new BigDecimal(stockList.get(0).getValue("StockNum").toString());
                    BigDecimal newstockNum = stockNum.subtract(orderNum);
                    ModifyChangeDetail change = new ModifyChangeDetail(dataid);
                    change.getPropertyChanges().put("StockNum", newstockNum);
                    stocklcp.modify(change);
                }
            }
            stocklcp.save();
        } finally {
            SpringBeanUtils.getBean(IBefSessionManager.class).closeCurrentSession();
        }
    }
```

## JPA 原生 SQL 查询

当 LCP 或 `EntityFilter` 无法表达多表关联、复杂聚合等查询时，可以使用 `EntityManager` 执行原生 SQL。

```java
private EntityManager entityManager = SpringBeanUtils.getBean(EntityManager.class);

private void updateMainData(String sdType, Date endDate, String dataId) {
    if (sdType == null || (!"New".equals(sdType) && !"Renew".equals(sdType))) {
        log.error("无效的 sdType：{}", sdType);
        return;
    }

    if (endDate == null || dataId == null || dataId.isEmpty()) {
        log.error("参数不完整：endDate={}, dataId={}", endDate, dataId);
        return;
    }

    JpaTransaction transaction = JpaTransaction.getTransaction();
    try {
        transaction.begin();
        log.info("定时任务更新主数据，类型：{}，结束时间：{}，dataId：{}", sdType, endDate, dataId);

        String sql;
        if ("New".equals(sdType)) {
            sql = "update GHMDMEMPLOYEEPROPS "
                    + "set SYS_DATETIME = now(), sec_end_time = :endDate "
                    + "where SYS_ID = :dataId";
        } else {
            sql = "update GHMDMEMPLOYEEPROPS "
                    + "set SYS_DATETIME = now(), IS_SECONDMENT = '2', sec_end_time = :endDate "
                    + "where SYS_ID = :dataId";
        }

        Query nativeQuery = entityManager.createNativeQuery(sql);
        nativeQuery.setParameter("endDate", endDate);
        nativeQuery.setParameter("dataId", dataId);

        int updateRow = nativeQuery.executeUpdate();
        log.info("更新影响行数：{}", updateRow);

        if (updateRow == 0) {
            log.warn("更新影响行数为 0，数据可能不存在或已更新，dataId：{}", dataId);
        }

        transaction.commit();
    } catch (Exception e) {
        log.error("更新主数据异常，sdType={}, endDate={}, dataId={}", sdType, endDate, dataId, e);
        try {
            transaction.rollback();
        } catch (Exception ex) {
            log.error("事务回滚失败", ex);
        }
    }
}
```

---

# 前端表单代码

## 弹窗关闭前保存并刷新列表

适用于点击保存类按钮关闭弹窗时，先保存弹窗表单；点击取消或关闭按钮时，不保存，直接刷新列表。

```typescript
modalBeforeClose(): Promise<boolean> | boolean {
    const eventParams = (this as any).getEventParams();
    const closeType = eventParams?.payload?.closeType;

    const modalId = 'WYOrganizationTypeForm-dab3';
    const modalRootId = 'root-component';
    const modalViewModel: ViewModel<ViewModelState> = (this as any).contextService.getModalViewModelById(modalId, modalRootId);
    const action = modalViewModel.uiStore.getValueByPath("/action");
    // 点击取消按钮或关闭按钮时，不保存，直接刷新列表
    if (closeType === 'cancel' || action === "LoadAndView1") {
        this.commandService.execute('Filter1');
        return true;
    }
    return (async () => {
      const saveSuccess = await modalViewModel['rootCustomSave1']();

      // 保存成功后刷新列表
      if (saveSuccess) {
        this.commandService.execute('Filter1');
      }

      return saveSuccess;
    })().catch((error) => {
      console.error('表单关闭前保存异常', error);
      return false;
    });
  }
```

使用注意：

- `modalId` 需要替换为实际弹窗标识。
- `modalRootId` 通常为 `root-component`，以实际项目为准。
- `Save1` 需要替换为弹窗中的实际保存方法。
- `Filter1` 需要替换为列表页的实际刷新命令。
- 如果弹窗 ViewModel 获取失败，建议先打印日志或增加空值判断，避免直接调用 `Save1` 报错。

## 表单验证、保存并提交

```typescript
/**
 * 表单校验通过后保存并提交
 */
responsetoolbaritemOnClick(): Promise<any> {
  const service = this.injector.get(ValidationService);

  return service.validateAll().then((valid) => {
    if (valid === false) {
      return false;
    }

    return this.viewModel['Save1']();
  }).then((saveSuccess) => {
    if (saveSuccess === false) {
      return false;
    }

    return this.viewModel['submitWithBizDefKey1']();
  });
}

/**
   * 自定义保存
   * @remarks 
   * @returns 
   */
  async customSave(): Promise<boolean> {
    try {
      console.log("公告保存");
      const validationService = this.injector.get(ValidationService);
      
      await validationService.validateAll();
      await this.commandService.execute("Save1");

      return true;

    } catch (error) {
      console.error("生成审批单据-保存失败:", error);
      return false;
    }
  }
```

## 配置自定义字段超链接

自定义 HTML：

```html
<span
  v-if="rowData['mailSendStatus']"
  @click="(context) => viewModel.current.datagridResendMail1({
    id: rowData.id,
    context: context
  })"
  class="badge badge-danger"
>
  邮件
</span>
```

配置方式：

- `datagridResendMail1`：表格组件中挂载的函数名称。
- 方法参数配置：`{EVENTPARAM~/id}`。
- 函数示例：

```typescript
resendMail(id): any {
  console.log('重新发送邮件，id=', id);
}
```

虚拟字段超链接可以使用列模板：

```html
<span
  @click="(context) => viewModel.current.datagridViewMonthOutagePlan1({
    id: rowData.id,
    context: context
  })"
  class="badge badge-danger"
>
  ≡
</span>
```

在设计器中增加 `datagridViewMonthOutagePlan1(id)` 方法，并将方法参数设置为 `{EVENTPARAM~/id}`。

## 打开弹窗

### 打开弹窗并传递参数

```typescript
/**
     * 打开弹窗事件
     * @remarks 
     * @param eventAction 事件
     * @returns 
     */
  openForm(eventAction): any {
    const modalConfig = null;
    const modalId = 'WYOrganizationTypeForm-dab3';

    const modalParams = {
      id: this.viewModel.entityStore.getValueByPath('/id'),
      action: eventAction // LoadAndView1 或 LoadAndEdit1
    };

    this.dialogService.openModal(modalConfig, modalId, modalParams);
  }
```

### 弹窗接收参数

弹窗初始化时，可以通过 `uiStore` 获取传入的参数：

```typescript
handleYearOutageList(id): any {
  console.log('年度停电计划 id=', id);

  const modalConfig = null;
  const modalId = 'YearOutageList-5lzj';

  const modalParams = {
    rowId: id,
    action: 'Load1'
  };

  this.dialogService.openModal(modalConfig, modalId, modalParams);
}
```

弹窗初始化事件中获取参数：

```typescript
const rowId = this.viewModel.uiStore.getValueByPath('/rowId');
```

## 帮助前事件传参

帮助字段弹出帮助（字典选择弹窗）前触发的事件，通过 `payload.customData.value` 把当前表单的上下文参数传给帮助弹窗，作为帮助的过滤条件。

```typescript
formgroupDictPicking(): any {
  const { payload, data } = this.getEventParams();
  const { customData, options } = payload;
  let finalUnitId = '';

  try {
    console.log('===== 尝试获取 selectUnitId =====');
    finalUnitId = this.viewModel.entityStore.getValueByPath('/selectUnitIds') || '';
  } catch (err) {
    // console.error('===== selectUnitId 不存在，切换为 unitId =====', err);
    // finalUnitId = this.viewModel.entityStore.getValueByPath('/unitId') || '';
  }

  console.log('最终使用的ID: ', finalUnitId);
  if (finalUnitId) {
    customData.value = {
      unitId: finalUnitId
    };
  }

  return true;
}
```

使用注意：

- 事件要挂到帮助字段的「帮助前事件」上，方法名由设计器生成，示例中的 `formgroupDictPicking` 需替换为实际方法名。
- 参数写在 `customData.value` 里，是整体覆盖赋值；要传多个参数时放进同一个对象，不要分多次赋值。
- 取值来源用 `entityStore.getValueByPath('/字段路径')`，字段路径按表单实际绑定路径填写。
- 取不到值或字段不存在时不要赋值，避免用空值把帮助原有的查询条件冲掉；`getValueByPath` 可能抛异常，用 `try/catch` 兜底或切换备选字段。
- 必须 `return true` 才会继续弹出帮助，返回 `false` 会中断打开。
- `payload` 里的 `data`、`options` 用不到可以不接收。

## 帮助前事件获取事件参数

帮助前事件中如果需要拿到 UI 事件传递过来的数据，使用 `this.context.eventParams`。这个写法在移动端和非移动端都适用，两端写法一致：

```typescript
// UI事件传递过来的数据
const eventParams = this.context.eventParams;
```

使用注意：

- 移动端和非移动端的帮助前事件都适用，不需要按端区分写法；新写代码建议统一用 `this.context.eventParams`。
- `eventParams` 就是 UI 事件传递过来的数据，业务字段通常在 `eventParams.payload` 下（如 `payload.closeType`、`payload.customData`），取值时用可选链 `eventParams?.payload?.xxx` 做空值判断。
- 帮助前事件要传帮助过滤条件时，把参数整体赋给 `eventParams.payload.customData.value`，并 `return true` 才会继续弹出帮助。
- 非移动端的既有代码里常见 `this.getEventParams()` 的写法，可以继续使用；移动端请用 `this.context.eventParams`。

## 获取表单状态

```typescript
const modalViewModel: ViewModel<ViewModelState> = (this as any)
  .contextService
  .getModalViewModelById(modalId, modalRootId);

const canSave = modalViewModel.stateMachine.getState()['canSave'];

if (!canSave) {
  this.commandService.execute('Filter1');
  return true;
}
```

## 可编辑列表赋值

```typescript
const id = this.viewModel.entityStore.getCurrentEntity().idValue;
const path = `/[${id}]`;

this.viewModel.entityStore.setValueByPath(
  `${path}/estLoss1`,
  result.EstLoss1
);
```

## 解析 URL 审批参数

优先使用 `URLSearchParams`，比手动拆分 URL 更简洁。

```typescript
parseApprParam(): void {
  const url = new URL(window.location.href);
  const month = url.searchParams.get('month');
  const genPlanOrgL2 = url.searchParams.get('genPlanOrgL2');
  const id = url.searchParams.get('id');

  console.log('卡片点击事件：', { month, genPlanOrgL2, id });

  this.viewModel.uiStore.setValueByPath('/apprId', id);
  this.commandService.execute('rootLoad1');
}
```

如果当前运行环境不支持 `URL`，可以保留手动解析方式：

```typescript
getParamFromUrl(url: string, param: string): string {
  const arrObj = url.split('?');
  if (arrObj.length <= 1) {
    return '';
  }

  const arrPara = arrObj[1].split('&');
  for (const item of arrPara) {
    const arr = item.split('=');
    if (arr.length > 1 && arr[0] === param) {
      return arr[1];
    }
  }

  return '';
}
```

## 变更历史按钮

```typescript
/**
 * 打开变更历史弹窗
 */
responsetoolbaritemOnClick(): any {
  const id = this.viewModel.entityStore.getCurrentEntity().idValue;
  const service = this.injector.get(ChgdrListUiService);

  // 第一个参数替换为业务实体元数据 ID
  service.showDialog('88b5902b-4ca6-4ffb-96ab-550c8e4e0a85', id);
}
```

## DataGrid 选中行

将选中行 ID 拼接后写入字段，可配合批量删除控件使用。

```typescript
/**
 * DataGrid 选中行事件
 */
datagridOnSelectItem(): any {
  const viewModel = this.viewModel
    .getModule()
    .getViewModel('detail-form-component');

  const eventParam = this['context'];
  const state = eventParam.uiStore.getState();
  const idsStr = state.ids.join(',');

  console.log(idsStr);

  viewModel.entityStore.setValueByPath('/relationTag', idsStr);
}
```

## 标题模板

```tsx
<span class="f-title-icon f-text-orna-bill">
  <i class="f-icon f-icon-page-title-record"></i>
</span>
<h4 class="f-title-text">资产维修报修申请表单|</h4>
<h5 class="f-title-subtitle">申请编号：{{ viewModel.bindingData.applyNo }}</h5>
<div class="f-title-status">
  <span v-if="viewModel.current.entityStore.getValueByPath('/billStatus/billState') === 'Billing'" class="badge badge-success">草稿</span>
  <span v-else-if="viewModel.current.entityStore.getValueByPath('/billStatus/billState') === 'SubmitApproval'" class="badge badge-success">待审核</span>
  <span v-else-if="viewModel.current.entityStore.getValueByPath('/billStatus/billState') === 'Approved'" class="badge badge-success">审核通过</span>
  <span v-else-if="viewModel.current.entityStore.getValueByPath('/billStatus/billState') === 'ApprovalNotPassed'" class="badge badge-success">审核未通过</span>
  <span v-else-if="viewModel.current.entityStore.getValueByPath('/billStatus/billState') === 'Abort'" class="badge badge-success">流程终止</span>
</div>
```

## 附件大小

```ts
(value, rowData, rowIndex) => {
    if (!value && value !== 0) return '-';
    const kb = (value / 1024).toFixed(2);
    return kb + ' KB';
}
```

## 列模板样式

```ts
<span v-if="rowData['billStatus']['billState'] === 'Billing'"  class="badge badge-info">草稿</span>
<span v-if="rowData['billStatus']['billState'] === 'SubmitApproval'"  class="badge badge-warning">审批中</span>
<span v-if="rowData['billStatus']['billState'] === 'Approved'"  class="badge badge-success">通过</span>
<span v-if="rowData['billStatus']['billState'] === 'ApprovalNotPassed'"  class="badge badge-danger">驳回</span>
```

## 前端发送请求

```typescript
sendRequest(): any {
  const repository = this.viewModel.repository as BefRepository<any>;
  const requestInfo = RequestInfoUtil.buildRequestInfo(repository);

  const requestConfig = {
    body: Object.assign({
      // id: '值'
    }, requestInfo)
  };

  const uri = '/api/runtime/sys/v1.0/users?param=';

  repository.apiProxy.request(HttpMethods.GET, uri, requestConfig).then((result) => {
    console.log(result);
  });
}
```

## 子表单元格编辑后查询并回填数据

单元格结束编辑后按 `userAccount` 补全该行用户信息。请求模板见「前端发送请求」，按行路径赋值的写法见「可编辑列表赋值」，这里只保留业务分支：

```typescript
datagridOnEndEditCell(obj): any {
  const editData = typeof obj === 'string' ? JSON.parse(obj) : obj;
  const userCode = editData.userAccount;
  const entityStore = this.viewModel.entityStore;
  const currentData = entityStore.getCurrentEntity();
  const path = `/[${currentData.idValue}]/userItems/[${editData.id}]/`;

  // 命中当前申请人：直接用表单上的申请人信息回填
  if (entityStore.getValueByPath('/applicantId/applicantId_code') === userCode) {
    entityStore.setValueByPath(`${path}userAccount`, userCode);
    entityStore.setValueByPath(`${path}userId`, entityStore.getValueByPath('/applicantId/applicantId'));
    entityStore.setValueByPath(`${path}userName`, entityStore.getValueByPath('/applicantId/applicantId_name'));
    entityStore.setValueByPath(`${path}sysOrgName`, entityStore.getValueByPath('/applicantId/applicantId_sysorgid_name'));
    entityStore.setValueByPath(`${path}orgNamePath`, '');
    return;
  }

  // 其他用户：按账号查询，命中唯一一条才回填
  const repository = this.viewModel.repository as BefRepository<any>;
  const requestConfig = { body: Object.assign({}, RequestInfoUtil.buildRequestInfo(repository)) };
  const uri = '/api/runtime/sys/v1.0/users?param=' + JSON.stringify({ code: userCode });

  repository.apiProxy.request(HttpMethods.GET, uri, requestConfig).then((result) => {
    if (!result?.data || result.totalCount !== 1) return;
    const user = result.data[0];
    entityStore.setValueByPath(`${path}userAccount`, user.code + ' ');
    entityStore.setValueByPath(`${path}userId`, user.id);
    entityStore.setValueByPath(`${path}userName`, user.name);
    entityStore.setValueByPath(`${path}sysOrgName`, user.sysOrgName);
    entityStore.setValueByPath(`${path}orgNamePath`, user.orgNamePath);
  });
}
```

## 表单宽度与标签宽度

用于让表单区域占满容器宽度，并统一行内表单的标签宽度，避免标签过窄导致文字换行或字段错位。

```css
.f-section-form.f-section {
    width: 100%;
}

.farris-form-controls-inline .farris-group-wrap .col-form-label,
.farris-form-inline .col-form-label {
    width: 10rem !important;
}
```

---

# 移动端代码

## 轻提示（Toast）服务

移动端视图模型里用 `ToastService` 弹轻提示，先从容器取出服务实例，再按类型调用。

```typescript
import { BaseDataService, ToastService } from '@farris/mobile-command-services';

private toastService: ToastService;

this.toastService = this.getService<ToastService>(ToastService);

this.toastService.info('info');           // 普通信息
this.toastService.success('success');     // 成功
this.toastService.warning('warning');     // 警告
this.toastService.error('error');         // 错误
this.toastService.showLoading('loading'); // 加载中
```

- 类型只决定图标和样式，提示文案自己传；移动端屏幕窄，文案尽量控制在 15 字以内。
- `showLoading` 是常驻的加载提示，请求成功或失败后都要主动关闭，否则页面会一直转圈。
- 官方文档：[轻提示服务](https://open.inspures.com/doc/#/doc/md/iGIX%2FiGIX_2506%2Fdevelop%2Flowcode-dev%2Fdev-sub%2Fmobile-dev%2Fservices%2Fui-services%2F%E8%BD%BB%E6%8F%90%E7%A4%BA%E6%9C%8D%E5%8A%A1.md)

## 移动端发起请求

移动端发起请求分两种，第一种是当前表单的外部 API 能查询到，先从容器取出 `BeActionService`，再通过 `invokeAction` 调用：

```typescript
import { BeActionService } from '@farris/mobile-command-services';

private beActionService: BeActionService;

this.beActionService = this.getService<BeActionService>(BeActionService);

const actionUri = 'tasksubmission';
const body = {
    // 参数
};

return this.beActionService.invokeAction(actionUri, 'PUT', null, null, body).subscribe(e => {
    // 执行相关动作
});
```

第二种是跨业务对象，先通过 `viewModelContext.bindingData` 获取当前表单数据，再取出对应业务对象的数据，用 `befRepository.apiProxy.request` 调用 API 中配置的 URI：

```typescript
// 获取当前表单数据
const data = this.viewModelContext.bindingData;

const actionUri1 = 'API中URI';
const vehicleInfo = data['vehicle']['vehicle'];
const body1 = {
    body: {
        // 参数
    }
};

this.befRepository.apiProxy.request('PUT', actionUri1, body1).subscribe(() => {
    // 执行动作
});
```

## 移动端常用上下文对象

移动端视图模型里常用的上下文对象都挂在 `this.viewModelContext` 上，按需取用：

```typescript
// 获取绑定数据对象
const bindingData = this.viewModelContext.bindingData;
// 获取变量对象
const uiState = this.viewModelContext.uiState;
// 获取状态机对象
const stateMachine = this.viewModelContext.stateMachine;
// 获取ID为list-page-component组件的视图上下文
const targetViewModelContext = this.getViewModelContextById('list-page-component');
```

- `bindingData`：当前表单的绑定数据对象，用于读取表单字段数据。
- `uiState`：变量对象，用于读取或修改页面级变量。
- `stateMachine`：状态机对象，用于读取或驱动表单当前状态。
- `getViewModelContextById('组件ID')`：按组件 ID 获取指定组件（如列表页 `list-page-component`）的视图上下文，组件 ID 以设计器中的实际标识为准。

## 表单变量（VoVariableService）

移动端获取和设置表单变量需要使用内置服务 `VoVariableService`，先从容器取出服务实例，再调用 `getValue` / `setValue`。

获取表单变量：

```typescript
// 导入VoVariableService
import { BaseDataService, VoVariableService} from '@farris/mobile-command-services';
// 初始化服务
const voVariableService =  this.getService<VoVariableService>(VoVariableService);
// 获取表单变量
const voStrVar = voVariableService.getValue('voStrVar');
```

为表单变量赋值：

```typescript
// 导入VoVariableService
import { BaseDataService, VoVariableService} from '@farris/mobile-command-services';
// 初始化服务
const voVariableService =  this.getService<VoVariableService>(VoVariableService);
// 为表单变量赋值
voVariableService.setValue('voStrVar', '表单变量值');
```

- `VoVariableService` 从 `@farris/mobile-command-services` 导入，通过 `this.getService<VoVariableService>(VoVariableService)` 取实例。
- `getValue('变量名')` 读取表单变量，`setValue('变量名', 值)` 修改表单变量；变量名需与表单设计器中配置的变量标识一致。
- 同一个方法里多次读写变量时，复用同一个 `voVariableService` 实例即可，不要重复初始化。

---

# 开发注意事项

- Java 代码中的实体配置 ID、字段名和子表名称必须与元数据保持一致。
- 关联字段赋值使用 `AssociationInfo`，不要直接给关联字段赋普通字符串。
- 查询结果需要按照数据 Mapping 中配置的字段名返回。
- 前端弹窗 ID、方法名和命令名通常由设计器生成，修改前需要先确认实际标识。
- 弹窗关闭前回调如果返回 `Promise<boolean>`，需要保证保存成功时返回 `true`，保存失败或发生异常时返回 `false`。
- 涉及数据库更新时，务必处理事务提交和回滚，并记录关键参数与异常堆栈。
- 删除、作废、撤销已提交审批的单据前，必须先 `abortProcInst` 终止流程实例，顺序为终止流程 → 删改单据 → `save()`；中途异常直接抛出，避免流程与单据状态不一致。
