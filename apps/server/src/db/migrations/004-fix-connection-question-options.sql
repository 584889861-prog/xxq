-- Fix connection questions that were imported as a single fill-like option.
-- This migration only touches the 14 known connection questions in bank 1337.

UPDATE questions q
JOIN question_banks b ON b.id = q.bank_id
SET q.type = '连线',
    q.reference_answer = 'A-1，B-3，C-2',
    q.answer_text = '参考答案：A-1，B-3，C-2'
WHERE b.exam_id = 1337 AND q.question_number = 487;

UPDATE questions q
JOIN question_banks b ON b.id = q.bank_id
SET q.type = '连线',
    q.reference_answer = 'A-2，B-3，C-1',
    q.answer_text = '参考答案：A-2，B-3，C-1'
WHERE b.exam_id = 1337 AND q.question_number = 488;

UPDATE questions q
JOIN question_banks b ON b.id = q.bank_id
SET q.type = '连线',
    q.reference_answer = 'A-3，B-1，C-2，D-4',
    q.answer_text = '参考答案：A-3，B-1，C-2，D-4'
WHERE b.exam_id = 1337 AND q.question_number = 489;

UPDATE questions q
JOIN question_banks b ON b.id = q.bank_id
SET q.type = '连线',
    q.reference_answer = 'A-2，B-3，C-1，D-4',
    q.answer_text = '参考答案：A-2，B-3，C-1，D-4'
WHERE b.exam_id = 1337 AND q.question_number = 528;

UPDATE questions q
JOIN question_banks b ON b.id = q.bank_id
SET q.type = '连线',
    q.reference_answer = 'A-5，B-4，C-3，D-2，E-1',
    q.answer_text = '参考答案：A-5，B-4，C-3，D-2，E-1'
WHERE b.exam_id = 1337 AND q.question_number = 578;

UPDATE questions q
JOIN question_banks b ON b.id = q.bank_id
SET q.type = '连线',
    q.reference_answer = 'A-2，B-3，C-4，D-1',
    q.answer_text = '参考答案：A-2，B-3，C-4，D-1'
WHERE b.exam_id = 1337 AND q.question_number = 892;

UPDATE questions q
JOIN question_banks b ON b.id = q.bank_id
SET q.type = '连线',
    q.reference_answer = 'A-5，B-1，C-4，D-6，E-2，F-3，G-7，H-8',
    q.answer_text = '参考答案：A-5，B-1，C-4，D-6，E-2，F-3，G-7，H-8'
WHERE b.exam_id = 1337 AND q.question_number = 893;

UPDATE questions q
JOIN question_banks b ON b.id = q.bank_id
SET q.type = '连线',
    q.reference_answer = 'A-3，B-2，C-1，D-4',
    q.answer_text = '参考答案：A-3，B-2，C-1，D-4'
WHERE b.exam_id = 1337 AND q.question_number = 894;

UPDATE questions q
JOIN question_banks b ON b.id = q.bank_id
SET q.type = '连线',
    q.reference_answer = 'A-5，B-1，C-2，D-3，E-4',
    q.answer_text = '参考答案：A-5，B-1，C-2，D-3，E-4'
WHERE b.exam_id = 1337 AND q.question_number = 895;

UPDATE questions q
JOIN question_banks b ON b.id = q.bank_id
SET q.type = '连线',
    q.reference_answer = 'A-1，B-3，C-4，D-2，E-5',
    q.answer_text = '参考答案：A-1，B-3，C-4，D-2，E-5'
WHERE b.exam_id = 1337 AND q.question_number = 896;

UPDATE questions q
JOIN question_banks b ON b.id = q.bank_id
SET q.type = '连线',
    q.reference_answer = 'A-1，B-5，C-2，D-6，E-3，F-7，G-4，H-9，I-8，J-10',
    q.answer_text = '参考答案：A-1，B-5，C-2，D-6，E-3，F-7，G-4，H-9，I-8，J-10

A-1,B-5,C-2,D-6,E-3,F-7,G-4,H-9,i- 8,J-10'
WHERE b.exam_id = 1337 AND q.question_number = 897;

UPDATE questions q
JOIN question_banks b ON b.id = q.bank_id
SET q.type = '连线',
    q.reference_answer = 'A-1，B-3，C-4，D-2',
    q.answer_text = '参考答案：A-1，B-3，C-4，D-2'
WHERE b.exam_id = 1337 AND q.question_number = 898;

UPDATE questions q
JOIN question_banks b ON b.id = q.bank_id
SET q.type = '连线',
    q.reference_answer = 'A-1，B-2，C-3，D-4',
    q.answer_text = '参考答案：A-1，B-2，C-3，D-4'
WHERE b.exam_id = 1337 AND q.question_number = 899;

UPDATE questions q
JOIN question_banks b ON b.id = q.bank_id
SET q.type = '连线',
    q.reference_answer = 'A-1，B-2，C-3',
    q.answer_text = '参考答案：A-1，B-2，C-3'
WHERE b.exam_id = 1337 AND q.question_number = 900;

DELETE qo FROM question_options qo
JOIN questions q ON q.id = qo.question_id
JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number IN (487, 488, 489, 528, 578, 892, 893, 894, 895, 896, 897, 898, 899, 900);

INSERT INTO question_options (question_id, option_key, option_text, option_html, is_reference, sort_order)
SELECT q.id, 'A', '802.1X认证', '802.1X认证', 0, 0
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 487
UNION ALL
SELECT q.id, 'B', 'Portal认证', 'Portal认证', 0, 1
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 487
UNION ALL
SELECT q.id, 'C', 'MAC地址认证', 'MAC地址认证', 0, 2
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 487
UNION ALL
SELECT q.id, '1', '员工PC接入有线网络场景', '员工PC接入有线网络场景', 0, 3
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 487
UNION ALL
SELECT q.id, '2', 'IP电话，打印机等哑终端接入的场景', 'IP电话，打印机等哑终端接入的场景', 0, 4
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 487
UNION ALL
SELECT q.id, '3', '访客接入场景', '访客接入场景', 0, 5
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 487;

INSERT INTO question_options (question_id, option_key, option_text, option_html, is_reference, sort_order)
SELECT q.id, 'A', 'POST操作', 'POST操作', 0, 0
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 488
UNION ALL
SELECT q.id, 'B', '代理上网', '代理上网', 0, 1
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 488
UNION ALL
SELECT q.id, 'C', '文件上传/下载大小', '文件上传/下载大小', 0, 2
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 488
UNION ALL
SELECT q.id, '1', '当允许文件上传操作时，可以配置告警阈值和阻断阈值，对上传和下载的文件大小进行控制', '当允许文件上传操作时，可以配置告警阈值和阻断阈值，对上传和下载的文件大小进行控制', 0, 3
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 488
UNION ALL
SELECT q.id, '2', '一般用于通过网页向服务器发送信息，例如论坛发帖，表单提交，用户名，密码登录', '一般用于通过网页向服务器发送信息，例如论坛发帖，表单提交，用户名，密码登录', 0, 4
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 488
UNION ALL
SELECT q.id, '3', '用户使用代理服务器访问特定网站，使用该功能时防火墙需部署在内网用户和代理服务器之间', '用户使用代理服务器访问特定网站，使用该功能时防火墙需部署在内网用户和代理服务器之间', 0, 5
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 488;

INSERT INTO question_options (question_id, option_key, option_text, option_html, is_reference, sort_order)
SELECT q.id, 'A', '总部与多个分支建立IPSec场景，且分支地址不固定', '总部与多个分支建立IPSec场景，且分支地址不固定', 0, 0
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 489
UNION ALL
SELECT q.id, 'B', '总部与多个分支建立IPSec场景，且分支地址不固定，无法使用预共享秘钥验证IPSec对等体身份', '总部与多个分支建立IPSec场景，且分支地址不固定，无法使用预共享秘钥验证IPSec对等体身份', 0, 1
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 489
UNION ALL
SELECT q.id, 'C', '总部与多个分支需要安全的传递组播业务', '总部与多个分支需要安全的传递组播业务', 0, 2
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 489
UNION ALL
SELECT q.id, 'D', '总部与多个分支建立IPSec场景，IPSec对等体中间存在NAT设备转换发起方源IP地址', '总部与多个分支建立IPSec场景，IPSec对等体中间存在NAT设备转换发起方源IP地址', 0, 3
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 489
UNION ALL
SELECT q.id, '1', 'IPSec证书认证', 'IPSec证书认证', 0, 4
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 489
UNION ALL
SELECT q.id, '2', 'GRE over IPSec', 'GRE over IPSec', 0, 5
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 489
UNION ALL
SELECT q.id, '3', 'IPSec策略模板', 'IPSec策略模板', 0, 6
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 489
UNION ALL
SELECT q.id, '4', 'NAT穿越', 'NAT穿越', 0, 7
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 489;

INSERT INTO question_options (question_id, option_key, option_text, option_html, is_reference, sort_order)
SELECT q.id, 'A', '用于实现拒绝服务攻击防范', '用于实现拒绝服务攻击防范', 0, 0
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 528
UNION ALL
SELECT q.id, 'B', '针对Web应用提供安全防护服务', '针对Web应用提供安全防护服务', 0, 1
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 528
UNION ALL
SELECT q.id, 'C', '实时监测网络信息，一旦发现攻击行为，立即相应，主动切断连接或发出告警', '实时监测网络信息，一旦发现攻击行为，立即相应，主动切断连接或发出告警', 0, 2
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 528
UNION ALL
SELECT q.id, 'D', '有效发现网络中的潜在威胁和高级威胁，实现安全态势感知，防患于未然', '有效发现网络中的潜在威胁和高级威胁，实现安全态势感知，防患于未然', 0, 3
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 528
UNION ALL
SELECT q.id, '1', 'IPS', 'IPS', 0, 4
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 528
UNION ALL
SELECT q.id, '2', 'AntiDDoS', 'AntiDDoS', 0, 5
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 528
UNION ALL
SELECT q.id, '3', 'WAF', 'WAF', 0, 6
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 528
UNION ALL
SELECT q.id, '4', 'HiSec Insight', 'HiSec Insight', 0, 7
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 528;

INSERT INTO question_options (question_id, option_key, option_text, option_html, is_reference, sort_order)
SELECT q.id, 'A', 'HSS', 'HSS', 0, 0
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 578
UNION ALL
SELECT q.id, 'B', 'CFW', 'CFW', 0, 1
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 578
UNION ALL
SELECT q.id, 'C', 'EdgeFW', 'EdgeFW', 0, 2
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 578
UNION ALL
SELECT q.id, 'D', 'WAF', 'WAF', 0, 3
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 578
UNION ALL
SELECT q.id, 'E', 'DBSS', 'DBSS', 0, 4
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 578
UNION ALL
SELECT q.id, '1', '数据库安全服务', '数据库安全服务', 0, 5
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 578
UNION ALL
SELECT q.id, '2', '为网站提供安全服务', '为网站提供安全服务', 0, 6
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 578
UNION ALL
SELECT q.id, '3', '云数据中心与外部东南北流量防护', '云数据中心与外部东南北流量防护', 0, 7
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 578
UNION ALL
SELECT q.id, '4', '为每台云服务器直接提供安全服务', '为每台云服务器直接提供安全服务', 0, 8
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 578
UNION ALL
SELECT q.id, '5', '为主机、工作负载、容器提供安全', '为主机、工作负载、容器提供安全', 0, 9
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 578;

INSERT INTO question_options (question_id, option_key, option_text, option_html, is_reference, sort_order)
SELECT q.id, 'A', '前端匹配', '前端匹配', 0, 0
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 892
UNION ALL
SELECT q.id, 'B', '后端匹配', '后端匹配', 0, 1
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 892
UNION ALL
SELECT q.id, 'C', '关键字匹配', '关键字匹配', 0, 2
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 892
UNION ALL
SELECT q.id, 'D', '精确匹配', '精确匹配', 0, 3
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 892
UNION ALL
SELECT q.id, '1', 'www.huawei.com', 'www.huawei.com', 0, 4
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 892
UNION ALL
SELECT q.id, '2', 'www.huawei', 'www.huawei', 0, 5
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 892
UNION ALL
SELECT q.id, '3', '“huawei', '“huawei', 0, 6
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 892
UNION ALL
SELECT q.id, '4', '*huawei*', '*huawei*', 0, 7
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 892;

INSERT INTO question_options (question_id, option_key, option_text, option_html, is_reference, sort_order)
SELECT q.id, 'A', '等待主备防火墙同步会话表等表项', '等待主备防火墙同步会话表等表项', 0, 0
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 893
UNION ALL
SELECT q.id, 'B', 'Shutdown备机的业务接口', 'Shutdown备机的业务接口', 0, 1
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 893
UNION ALL
SELECT q.id, 'C', 'Undo shutdown备机的心跳接口', 'Undo shutdown备机的心跳接口', 0, 2
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 893
UNION ALL
SELECT q.id, 'D', 'Undo shutdown备机的业务接口', 'Undo shutdown备机的业务接口', 0, 3
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 893
UNION ALL
SELECT q.id, 'E', 'Shutdown备机的心跳接口', 'Shutdown备机的心跳接口', 0, 4
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 893
UNION ALL
SELECT q.id, 'F', '升级备机的系统软件版本', '升级备机的系统软件版本', 0, 5
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 893
UNION ALL
SELECT q.id, 'G', '验证备机的升级结果', '验证备机的升级结果', 0, 6
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 893
UNION ALL
SELECT q.id, 'H', '保存配置', '保存配置', 0, 7
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 893
UNION ALL
SELECT q.id, '1', '1', '1', 0, 8
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 893
UNION ALL
SELECT q.id, '2', '2', '2', 0, 9
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 893
UNION ALL
SELECT q.id, '3', '3', '3', 0, 10
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 893
UNION ALL
SELECT q.id, '4', '4', '4', 0, 11
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 893
UNION ALL
SELECT q.id, '5', '5', '5', 0, 12
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 893
UNION ALL
SELECT q.id, '6', '6', '6', 0, 13
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 893
UNION ALL
SELECT q.id, '7', '7', '7', 0, 14
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 893
UNION ALL
SELECT q.id, '8', '8', '8', 0, 15
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 893;

INSERT INTO question_options (question_id, option_key, option_text, option_html, is_reference, sort_order)
SELECT q.id, 'A', 'ESP header', 'ESP header', 0, 0
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 894
UNION ALL
SELECT q.id, 'B', 'AH Header', 'AH Header', 0, 1
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 894
UNION ALL
SELECT q.id, 'C', 'NEW IP Header', 'NEW IP Header', 0, 2
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 894
UNION ALL
SELECT q.id, 'D', 'Raw IP Header', 'Raw IP Header', 0, 3
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 894
UNION ALL
SELECT q.id, '1', '1', '1', 0, 4
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 894
UNION ALL
SELECT q.id, '2', '2', '2', 0, 5
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 894
UNION ALL
SELECT q.id, '3', '3', '3', 0, 6
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 894
UNION ALL
SELECT q.id, '4', '4', '4', 0, 7
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 894;

INSERT INTO question_options (question_id, option_key, option_text, option_html, is_reference, sort_order)
SELECT q.id, 'A', '防火墙利用Server功能将报文的目的地址由1.1.1.10转换为WEB服务器的私网地址10.1.1.10', '防火墙利用Server功能将报文的目的地址由1.1.1.10转换为WEB服务器的私网地址10.1.1.10', 0, 0
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 895
UNION ALL
SELECT q.id, 'B', 'ISP1用户通过域名www.example.com访问企业的WEB服务器，发起DNS请求', 'ISP1用户通过域名www.example.com访问企业的WEB服务器，发起DNS请求', 0, 1
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 895
UNION ALL
SELECT q.id, 'C', 'DNS服务器返回解析后的IP地址1.1.1.10和2.2.2.10', 'DNS服务器返回解析后的IP地址1.1.1.10和2.2.2.10', 0, 2
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 895
UNION ALL
SELECT q.id, 'D', '防火墙根据智能DNS映射表将DNS回应报文中的IP地址修改为1.1.1.10，映射表中记录了出接口G0/0/1对应映射表后的地址1.1.1.10', '防火墙根据智能DNS映射表将DNS回应报文中的IP地址修改为1.1.1.10，映射表中记录了出接口G0/0/1对应映射表后的地址1.1.1.10', 0, 3
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 895
UNION ALL
SELECT q.id, 'E', 'ISP1用户以返回的IP地址1.1.1.10为目的进行访问到达防火墙', 'ISP1用户以返回的IP地址1.1.1.10为目的进行访问到达防火墙', 0, 4
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 895
UNION ALL
SELECT q.id, '1', '1', '1', 0, 5
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 895
UNION ALL
SELECT q.id, '2', '2', '2', 0, 6
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 895
UNION ALL
SELECT q.id, '3', '3', '3', 0, 7
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 895
UNION ALL
SELECT q.id, '4', '4', '4', 0, 8
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 895
UNION ALL
SELECT q.id, '5', '5', '5', 0, 9
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 895;

INSERT INTO question_options (question_id, option_key, option_text, option_html, is_reference, sort_order)
SELECT q.id, 'A', '扫描类攻击', '扫描类攻击', 0, 0
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 896
UNION ALL
SELECT q.id, 'B', '畸形报文类攻击', '畸形报文类攻击', 0, 1
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 896
UNION ALL
SELECT q.id, 'C', '畸形报文类攻击', '畸形报文类攻击', 0, 2
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 896
UNION ALL
SELECT q.id, 'D', '特殊报文类攻击', '特殊报文类攻击', 0, 3
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 896
UNION ALL
SELECT q.id, 'E', '特殊报文类攻击', '特殊报文类攻击', 0, 4
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 896
UNION ALL
SELECT q.id, '1', 'IP地址扫描攻击', 'IP地址扫描攻击', 0, 5
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 896
UNION ALL
SELECT q.id, '2', 'ICMP重定向攻击', 'ICMP重定向攻击', 0, 6
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 896
UNION ALL
SELECT q.id, '3', 'Ping of death攻击', 'Ping of death攻击', 0, 7
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 896
UNION ALL
SELECT q.id, '4', 'Fraggle攻击', 'Fraggle攻击', 0, 8
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 896
UNION ALL
SELECT q.id, '5', 'Tracert攻击', 'Tracert攻击', 0, 9
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 896;

INSERT INTO question_options (question_id, option_key, option_text, option_html, is_reference, sort_order)
SELECT q.id, 'A', '客户端触发802.1x认证', '客户端触发802.1x认证', 0, 0
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 897
UNION ALL
SELECT q.id, 'B', 'RADIUS 服务器启动和客户端EAP 认证方法的协商', 'RADIUS 服务器启动和客户端EAP 认证方法的协商', 0, 1
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 897
UNION ALL
SELECT q.id, 'C', '认证设备请求客户端的身份信息', '认证设备请求客户端的身份信息', 0, 2
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 897
UNION ALL
SELECT q.id, 'D', 'RADIUS 服务器发送RADIUS Access-Challenge报 文给认证设备，设备将其中的EAP 信息转发给客户端', 'RADIUS 服务器发送RADIUS Access-Challenge报 文给认证设备，设备将其中的EAP 信息转发给客户端', 0, 3
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 897
UNION ALL
SELECT q.id, 'E', '客户端发送身份信息给认证设备', '客户端发送身份信息给认证设备', 0, 4
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 897
UNION ALL
SELECT q.id, 'F', '客户端发送Challenge Response信息给认证设备', '客户端发送Challenge Response信息给认证设备', 0, 5
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 897
UNION ALL
SELECT q.id, 'G', '认证设备将客户端身份信息封装在RADIUS 报文中，发送给认证服务器进行处理', '认证设备将客户端身份信息封装在RADIUS 报文中，发送给认证服务器进行处理', 0, 6
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 897
UNION ALL
SELECT q.id, 'H', 'RADIUS服务器收到后，如果客户端与服务器选 择的认证方法一致，EAP 认证方法协商成功，开始认证', 'RADIUS服务器收到后，如果客户端与服务器选 择的认证方法一致，EAP 认证方法协商成功，开始认证', 0, 7
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 897
UNION ALL
SELECT q.id, 'I', '认证设备将Challenge Response信息封装到 RADIUS 报文中发给RADIUS 服务器', '认证设备将Challenge Response信息封装到 RADIUS 报文中发给RADIUS 服务器', 0, 8
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 897
UNION ALL
SELECT q.id, 'J', 'RADIUS 服务器完成对客户端身份验证之后，通知设备认证成功', 'RADIUS 服务器完成对客户端身份验证之后，通知设备认证成功', 0, 9
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 897
UNION ALL
SELECT q.id, '1', '1', '1', 0, 10
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 897
UNION ALL
SELECT q.id, '2', '2', '2', 0, 11
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 897
UNION ALL
SELECT q.id, '3', '3', '3', 0, 12
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 897
UNION ALL
SELECT q.id, '4', '4', '4', 0, 13
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 897
UNION ALL
SELECT q.id, '5', '5', '5', 0, 14
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 897
UNION ALL
SELECT q.id, '6', '6', '6', 0, 15
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 897
UNION ALL
SELECT q.id, '7', '7', '7', 0, 16
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 897
UNION ALL
SELECT q.id, '8', '8', '8', 0, 17
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 897
UNION ALL
SELECT q.id, '9', '9', '9', 0, 18
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 897
UNION ALL
SELECT q.id, '10', '10', '10', 0, 19
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 897;

INSERT INTO question_options (question_id, option_key, option_text, option_html, is_reference, sort_order)
SELECT q.id, 'A', '带宽保证', '带宽保证', 0, 0
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 898
UNION ALL
SELECT q.id, 'B', '带宽限制', '带宽限制', 0, 1
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 898
UNION ALL
SELECT q.id, 'C', '并发连接数限制', '并发连接数限制', 0, 2
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 898
UNION ALL
SELECT q.id, 'D', '新建连接速率限制', '新建连接速率限制', 0, 3
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 898
UNION ALL
SELECT q.id, '1', '保证网络中关键业务所需的带宽，当线路繁忙时，确保此类业务不受影响', '保证网络中关键业务所需的带宽，当线路繁忙时，确保此类业务不受影响', 0, 4
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 898
UNION ALL
SELECT q.id, '2', '限制每秒新建的连接数，可以间接保护内网服务器的系统资源，避免服务器的关键业务受到影响', '限制每秒新建的连接数，可以间接保护内网服务器的系统资源，避免服务器的关键业务受到影响', 0, 5
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 898
UNION ALL
SELECT q.id, '3', '③ 限制网络中非关键业务占用的带宽，避免此类业务消耗大量带宽资源，影响其他业务', '③ 限制网络中非关键业务占用的带宽，避免此类业务消耗大量带宽资源，影响其他业务', 0, 6
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 898
UNION ALL
SELECT q.id, '4', '④ 限制业务的连接数，有利于降低该业务占用的带宽，还可以节省设备的会话资源', '④ 限制业务的连接数，有利于降低该业务占用的带宽，还可以节省设备的会话资源', 0, 7
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 898;

INSERT INTO question_options (question_id, option_key, option_text, option_html, is_reference, sort_order)
SELECT q.id, 'A', '手工分配', '手工分配', 0, 0
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 899
UNION ALL
SELECT q.id, 'B', '手工分配', '手工分配', 0, 1
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 899
UNION ALL
SELECT q.id, 'C', '手工分配', '手工分配', 0, 2
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 899
UNION ALL
SELECT q.id, 'D', '定额分配', '定额分配', 0, 3
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 899
UNION ALL
SELECT q.id, '1', '接口', '接口', 0, 4
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 899
UNION ALL
SELECT q.id, '2', 'VLAN', 'VLAN', 0, 5
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 899
UNION ALL
SELECT q.id, '3', '带宽', '带宽', 0, 6
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 899
UNION ALL
SELECT q.id, '4', '日志缓冲区', '日志缓冲区', 0, 7
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 899;

INSERT INTO question_options (question_id, option_key, option_text, option_html, is_reference, sort_order)
SELECT q.id, 'A', 'Display ike sa', 'Display ike sa', 0, 0
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 900
UNION ALL
SELECT q.id, 'B', 'Display ipsec sa', 'Display ipsec sa', 0, 1
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 900
UNION ALL
SELECT q.id, 'C', 'Display ipsec statistic', 'Display ipsec statistic', 0, 2
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 900
UNION ALL
SELECT q.id, '1', '查看IKE SA协商结果', '查看IKE SA协商结果', 0, 3
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 900
UNION ALL
SELECT q.id, '2', '查看IPSEC SA配置信息与协商结果', '查看IPSEC SA配置信息与协商结果', 0, 4
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 900
UNION ALL
SELECT q.id, '3', '查看IPSEC 处理报文的统计信息', '查看IPSEC 处理报文的统计信息', 0, 5
FROM questions q JOIN question_banks b ON b.id = q.bank_id
WHERE b.exam_id = 1337 AND q.question_number = 900;
