/*



微博超话签到脚本1
作者：fengyuan2333
github:https://github.com/fengyuan2333
更新时间: 2026/12/25
更新说明：
1、增加了并发处理，大大提升效率。

脚本兼容: QuantumultX, Surge4, Loon, JsBox, Node.js


获取Cookie说明：
ios打开微博轻享版，并点到超话界面，提示保存cookie成功即可继续。



脚本将在每天上午9:00执行, 您可以修改执行时间。

如果使用Node.js, 需自行安装'request'模块. 例: npm install request -g 和 npm install --save node-localstorage

Node.js环境变量相关：
Cookie：IQIYI_COOKIE
Debug调试：IQIYI_DEBUG
Bark通知推送Key：BARK_PUSH
Bark服务端(默认官方)：BARK_SERVER


JsBox, Node.js用户获取Cookie说明：
方法一手机：开启抓包, 打开微博轻享版 ——》 关注的超话 ， 返回抓包APP搜索URL关键字 api/weibo.cn/2/cardlist 复制链接填入以下脚本变量或环境变量中即可

*/





let API_URL = "https://api.weibo.cn/2/cardlist";

// 初始化请求统计变量
let totalRequests = 0;


var cache = {
  firstPageTopics: [],
  sinceIds: [],
  lastUpdateTime: null
};

var pageFetchConcurrency = 3; // 分页并发数(限制并发避免请求过频被屏蔽)
var pageFetchDelay = 200; // 分页并发请求间隔, 单位ms
var cacheTTL = 72 * 60 * 60 * 1000; // 超话列表缓存有效期, 单位ms
var maxSignRounds = 3; // 签到复查最大轮数



// 保存缓存到本地存储
function saveCache() {
  $nobyda.write(JSON.stringify(cache), 'WeiboTopicsCache');
}

// 从本地存储读取缓存(校验格式与有效期, 旧格式或过期自动失效)
function loadCache() {
  const cacheStr = $nobyda.read('WeiboTopicsCache');
  let valid = false;
  if (cacheStr) {
    try {
      const parsed = JSON.parse(cacheStr);
      if (parsed && Array.isArray(parsed.firstPageTopics) && Array.isArray(parsed.sinceIds)
        && parsed.lastUpdateTime && (Date.now() - parsed.lastUpdateTime) < cacheTTL) {
        cache = parsed;
        valid = true;
      } else {
        console.log('缓存格式过旧或已过期，将重新获取数据');
      }
    } catch (e) {
      console.log('缓存解析失败，将重新获取数据');
    }
  }
  if (!valid) {
    cache = { firstPageTopics: [], sinceIds: [], lastUpdateTime: null };
  }
}

// 比较两个超话列表是否一致(只比对标题)
function compareTopicLists(list1, list2) {
  if (!list1 || !list2 || list1.length !== list2.length) return false;
  return list1.every((topic, index) => 
    topic.title === list2[index].title
  );
}

// 提取超话标题列表
function extractTopicTitles(topics) {
  return topics.map(topic => ({
    title: topic.title
  }));
}

// 拼接分页请求链接(since_id为JSON字符串, 需URL编码; 空游标表示第一页)
function buildTopicLink(paramsStr, sinceId) {
  return sinceId ? paramsStr + '&since_id=' + encodeURIComponent(sinceId) : paramsStr;
}

// 并发池: 限制同时进行的任务数量, 结果按任务顺序返回
async function runWithConcurrency(tasks, limit, interval = 0) {
  const results = new Array(tasks.length);
  let next = 0;
  async function worker() {
    while (next < tasks.length) {
      const i = next++;
      results[i] = await tasks[i]();
      if (interval > 0 && next < tasks.length) {
        await new Promise(resolve => setTimeout(resolve, interval));
      }
    }
  }
  const workers = [];
  for (let i = 0; i < Math.min(limit, tasks.length); i++) {
    workers.push(worker());
  }
  await Promise.all(workers);
  return results;
}

// 使用缓存的分页游标并发获取超话列表, 任一分页失败返回null(由调用方回退逐页重拉)
async function getTopicsWithCache(paramsStr) {
  const tasks = cache.sinceIds.map(sinceId => () =>
    get_topics(buildTopicLink(paramsStr, sinceId), headers1)
  );
  const results = await runWithConcurrency(tasks, pageFetchConcurrency, pageFetchDelay);
  for (const result of results) {
    if (!result || result.msg !== '获取成功') return null;
  }
  return results.reduce((acc, curr) =>
    acc.concat(curr.topic), []
  );
}


let SIGN_URL = "https://api.weibo.cn/2/page/button";
let headers1 = {
    "Accept": "*/*",
    "User-Agent": "Weibo/81434 (iPhone; iOS 17.0; Scale/3.00)",
    "SNRT": "normal",
    "X-Sessionid": "6AFD786D-9CFA-4E18-BD76-60D349FA8CA2",
    // "Accept-Encoding": "gzip, deflate",
    "Accept-Encoding": "",
    "X-Validator": "QTDSOvGXzA4i8qLXMKcdkqPsamS5Ax1wCJ42jfIPrNA=",
    "Host": "api.weibo.cn",
    "x-engine-type": "cronet-98.0.4758.87",
    "Connection": "keep-alive",
    "Accept-Language": "en-US,en",
    "cronet_rid": "6524001",
    "Authorization": "",
    "X-Log-Uid": "5036635027",
};
//
// let headers1={  'sec-fetch-dest':'document',
//     'accept-language':'zh-CN,zh-Hans;q=0.9',
//     'user-agent':'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1',
//     'accept':'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
//     'accept-encoding':'gzip, deflate',
//     'sec-fetch-site':'none',
//     'sec-fetch-mode':'navigate',
// };

var cookie='';

var barkKey = ''; //Bark APP 通知推送Key

var barkServer = ''; //Bark APP 通知服务端地址(默认官方)

var barkEnabled = true; //Bark 通知开关: 配置了BarkKey即推送(默认开启); Loon插件开关 wb_bark=false 可关闭

var retry=5;//失败时重试次数;
var retry_time=1000//重试间隔,单位:ms;
var sign_time=100//超话签到间隔,单位ms;

// 解析Loon插件传入的Bark参数($argument可能是插件对象或字符串), 合并到脚本配置
function applyBarkConfig() {
  var arg = (typeof $argument === 'undefined' || $argument === null) ? null : $argument;
  if (typeof arg === 'string') {
    var text = arg.trim();
    if (text) {
      try {
        var parsed = JSON.parse(text);
        if (parsed && typeof parsed === 'object') arg = parsed;
      } catch (e) {}
    }
    if (typeof arg === 'string') {
      var lower = arg.trim().toLowerCase();
      if (lower === 'true' || lower === '1' || lower === 'on') { barkEnabled = true; return; }
      if (lower === 'false' || lower === '0' || lower === 'off') { barkEnabled = false; return; }
      // 兼容 "wb_bark=true&wb_bark_key=xxx&wb_bark_server=xxx" 形式
      arg.split(/[&,;]/).forEach(function (pair) {
        var idx = pair.indexOf('=');
        if (idx > 0) assignBarkParam(pair.slice(0, idx).trim(), pair.slice(idx + 1).trim());
      });
      return;
    }
  }
  if (Array.isArray(arg)) {
    // 兼容参数以数组形式传入的情况(按声明顺序: 开关, Key, 服务端)
    assignBarkParam('wb_bark', arg[0]);
    assignBarkParam('wb_bark_key', arg[1]);
    assignBarkParam('wb_bark_server', arg[2]);
    return;
  }
  if (arg && typeof arg === 'object') {
    Object.keys(arg).forEach(function (key) {
      assignBarkParam(key, arg[key]);
    });
  }
}

function assignBarkParam(key, value) {
  if (value === undefined || value === null) return;
  if (key === 'wb_bark' || key === 'bark' || key === 'bark_enabled' || key === 'barkEnabled' || key === 'enabled') {
    if (typeof value === 'boolean') {
      barkEnabled = value;
    } else {
      var s = String(value).trim().toLowerCase();
      barkEnabled = s === 'true' || s === '1' || s === 'on' || s === 'yes';
    }
  } else if (key === 'wb_bark_key' || key === 'bark_key' || key === 'barkKey') {
    if (String(value) !== '') barkKey = String(value);
  } else if (key === 'wb_bark_server' || key === 'bark_server' || key === 'barkServer') {
    if (String(value) !== '') barkServer = String(value);
  }
}

/*********************
QuantumultX 远程脚本配置:
**********************
[task_local]
# 微博超话签到
0 9 * * * https://raw.githubusercontent.com/fengyuan2333/Script/refs/heads/main/weibo_sign/weibo_sign.js

[rewrite_local]
# 获取Cookie
^https?://m?api\.weibo\.c(n|om)\/2\/(cardlist) url script-request-header https://raw.githubusercontent.com/fengyuan2333/Script/refs/heads/main/weibo_sign/weibo_sign.js

[mitm]
hostname= api.weibo.cn

**********************
Surge 4.2.0+ 脚本配置:
**********************
[Script]
微博超话签到 = type=cron,cronexp=0 9 * * *,timeout=120,script-path=script-request-header https://raw.githubusercontent.com/fengyuan2333/Script/refs/heads/main/weibo_sign/weibo_sign.js

微博超话获取Cookie = type=http-request,pattern=^https?://m?api\.weibo\.c(n|om)\/2\/(cardlist),script-path=script-request-header https://raw.githubusercontent.com/fengyuan2333/Script/refs/heads/main/weibo_sign/weibo_sign.js

[MITM]
hostname= api.weibo.cn

************************
Loon 2.1.0+ 脚本配置:
************************

[Script]
# 微博超话签到
cron "0 9 * * *" script-path=https://raw.githubusercontent.com/fengyuan2333/Script/refs/heads/main/weibo_sign/weibo_sign.js

# 获取Cookie
http-request ^https?://m?api\.weibo\.c(n|om)\/2\/(cardlist) script-path=https://raw.githubusercontent.com/fengyuan2333/Script/refs/heads/main/weibo_sign/weibo_sign.js

[Mitm]
hostname= api.weibo.cn

*/



var execStartTime = Date.now();
var LogDetails = false; // 响应日志
var pushMsg = [];



var $nobyda = nobyda();

(async () => {


    // 优先使用Loon自动捕获并写入存储的最新Cookie, 其次使用脚本内变量/环境变量
  cookie = $nobyda.read("CookieWeiBo") || cookie
  LogDetails = $nobyda.read("WeiBo_LogDetails") === "true" ? true : LogDetails
  applyBarkConfig()
  if (typeof process !== 'undefined' && typeof process.env !== 'undefined') {
    cookie = cookie || process.env.WEIBO_COOKIE;
    LogDetails = LogDetails || process.env.WEIBO_DEBUG;
    barkEnabled = barkEnabled || !!process.env.BARK_PUSH;
    barkKey = barkKey || process.env.BARK_PUSH;
    barkServer = barkServer || process.env.BARK_SERVER;
  }
  console.log('Bark 通知: ' + (barkEnabled ? '已开启' : '已关闭') + ', Bark Key: ' + (barkKey ? '已配置' : '未配置') + ', 插件参数: ' + (typeof $argument === 'undefined' || $argument === null ? '未传入' : (Array.isArray($argument) ? '数组' : typeof $argument)));



  if ($nobyda.isRequest) {
    GetCookie()
  } else if (cookie) {
    if (cookie.includes("gsid")){



var succeeded=false;
var jsonParams = urlParamsToJson(cookie);
var username='';
var username_return={'issuccess':false};
var loperror=0;
var message_to_push = "";
var message_to_push_count=0;
var message_to_push_fail_count=0;
while (succeeded==false && loperror<=retry){
    try {



        var username_return= await get_username_wait(jsonParams['str']);


var isskip=false;

if (username_return['issuccess']==true){
    username=username_return['username'];


}else{
    isskip=true;
    break;

}



// username= await get_username_wait(jsonParams['str']);


// var since_id=await get_since_id(jsonParams['str']);

// jsonParams['json']['count']='100';
jsonParams['json']['page']='1';
delete jsonParams['json']['since_id'];
headers1['Authorization']=generate_authorization(jsonParams['json']);
var jsonParams2=ParamsJsonUpdate(jsonParams);

var signRound = 0;
while(isskip==false){
                signRound++;
                if (signRound > maxSignRounds) {
                    console.log('签到复查已达最大轮数' + maxSignRounds + '轮，结束本次签到');
                    break;
                }
                var output = "";
                var page = 1;
                var topics_count = [];

                // 加载缓存
                loadCache();

                // 获取第一页数据
                const firstPageTopics = await get_topics(jsonParams2['str'], headers1);

                // 检查是否获取成功
                if (!firstPageTopics || !firstPageTopics.topic || firstPageTopics.msg=='获取失败') {
                    console.log('获取超话列表失败，跳过后续处理' + (firstPageTopics && firstPageTopics.errmsg ? '：' + firstPageTopics.errmsg : ''));
                    $nobyda.notify("获取超话列表失败，跳过后续处理", `@${username}`, firstPageTopics && firstPageTopics.errmsg ? firstPageTopics.errmsg : '');
                    return;
                }

                // 提取纯标题信息用于比对
                const firstPageTitles = extractTopicTitles(firstPageTopics.topic);

                const cachedTitles = cache.firstPageTopics.length > 0 ?
                  extractTopicTitles(cache.firstPageTopics) : [];

                // 检查缓存是否有效
                let fromCache = false;
                if (cachedTitles.length > 0 && compareTopicLists(firstPageTitles, cachedTitles)) {
                  console.log('使用缓存的分页游标并发获取超话列表...');
                  totalRequests++;
                  const cachedTopics = await getTopicsWithCache(jsonParams2['str']);
                  if (cachedTopics !== null) {
                    topics_count = cachedTopics;
                    fromCache = true;
                  } else {
                    console.log('缓存分页请求失败，回退为逐页重新获取...');
                  }
                }
                if (!fromCache) {
                  console.log('重新获取所有超话列表...');
                  totalRequests++;
                  // 保存第一页数据用于后续比对
                  cache.firstPageTopics = firstPageTopics.topic;
                  cache.sinceIds = [''];
                  topics_count = firstPageTopics.topic ? [...firstPageTopics.topic] : [];
                  var since_id11 = firstPageTopics['since_id'];
                  var crawlComplete = true;
                  // 从第一页返回的真实游标开始逐页获取
                  while (since_id11 != '') {
                    page++;
                    console.log('正在请求第'+page+'页');
                    const currentLink = buildTopicLink(jsonParams2['str'], since_id11);
                    const topics = await get_topics(currentLink, headers1);
                    if (topics['msg'] == '获取失败') {
                      console.log('第'+page+'页获取失败' + (topics.errmsg ? '：' + topics.errmsg : ''));
                      crawlComplete = false;
                      break;
                    }
                    cache.sinceIds.push(since_id11);
                    topics_count = [...topics_count, ...topics['topic']];
                    since_id11 = topics['since_id'];
                    if (since_id11 != '') await new Promise(resolve => setTimeout(resolve, pageFetchDelay));
                  }
                  // 抓取完整才保存缓存, 否则清空避免下次误用半截数据
                  if (crawlComplete) {
                    cache.lastUpdateTime = new Date().getTime();
                  } else {
                    cache = { firstPageTopics: [], sinceIds: [], lastUpdateTime: null };
                  }
                  saveCache();
                }
                
                console.log('获取完成,总共超话【'+topics_count.length+'】个');



                // console.log(topics);
                var isjump=false;
                for (let key in topics_count) {
                    if(topics_count[key]['sign_action']!=null){
                        // console.log(topics[key]);
                        // console.log('说明需要签到，不跳过');
                        isjump=true;
                    }
                    else{
                        // console.log('说明无需签到，跳过');
                    }
                }
                if(isjump==false){
                    // console.log('跳过了');
                    break;
                }
                for (let key in topics_count) {
                    output +='超话标题:'+topics_count[key]['title']+"状态:"+topics_count[key]['sign_status'];
                }
                // console.log(111);
                console.log('开始并发签到...');
                const signResults = await batchSignTopics(topics_count, jsonParams2['str']);
                message_to_push_count += signResults.filter(msg => msg && !msg.includes('失败')).length;
                message_to_push_fail_count= signResults.filter(msg => msg && msg.includes('失败')).length;
                message_to_push = signResults.join('\n');
                console.log('并发签到完成！');
                }
succeeded=true;
                // console.log('跳出循环');

// print('微博签到结果',message_to_push)
    console.log('微博签到结果');
console.log(message_to_push);






    }catch(error){
    console.log('出错,等待10秒后进行第'+loperror+1+'次重试');
    console.log(error);
    await $nobyda.wait(10000);
    console.log('10秒等待完成');
    loperror++;
    }
}


if(username_return['issuccess']){
    const executionTime = ((Date.now() - execStartTime) / 1000).toFixed(2);
    let summary = `执行完成 ✅\n总用时: ${executionTime}秒\n`;
    
    // if (totalRequests > 0) {
    //     const batchSize = dynamicBatchSize || defaultBatchSize;
    //     summary += `批次大小: ${batchSize}\n`;
        

    // }

    if (topics_count && topics_count.length > 0) {
        const successCount = message_to_push_count || 0;
        // const failCount = topics_count.length - successCount;
        const failCount = message_to_push_fail_count||0;

        summary += `总超话数: ${topics_count.length}\n`;
        if (message_to_push_count > 0) {
          if (failCount>0) summary+=`⭕️本次签到有失败，建议执行一遍\n`;
            summary += `✓ 本次成功签到: ${successCount}\n`;
            // summary += `✗ 失败: ${failCount}\n`;
            summary += `✗ 失败: ${failCount}\n`;
            summary += `详细信息:\n${message_to_push}`;
        } else {
            summary += '🎆当前没有需要签到的超话';
        }
    } else {
        summary += '未获取到超话列表';
    }
    
    $nobyda.notify("微博超话签到执行完成", `@${username}`, summary);
    console.log("微博超话签到", `@${username}`, summary);

  }else{
    $nobyda.notify("微博超话签到执行失败", '', username_return['errmsg']);
}

        await $nobyda.time();
    } else {
      console.log(`Cookie缺少关键值，需重新获取`)
    }
  } else {
    $nobyda.notify("微博超话签到", "", "签到终止, 未获取Cookie");
  }
})().finally(async () => {
  await $nobyda.waitBark();
  $nobyda.done();
})

// # 提取cookie中的gsid
function generate_authorization(cookie){
    // gsid = cookie.get("gsid")
    // if gsid is not None:
    //     return f"WB-SUT {gsid}"
    // else:
    //     return None
    var gsid=cookie['gsid'];
    return('WB-SUT '+gsid)
}

//提取username
function get_username_wait(params){
  return new Promise(resolve => {

      var URL = {
          url:'https://api.weibo.cn/2/profile/me?'+params,
          headers:headers1,
      }
      var returnmsg={
          issuccess:false,
              username:''
      }

    $nobyda.get(URL, function (error, response, data) {
    var username1='';

      const Details = LogDetails ? `msg:\n${data || error}` : '';
      try {
        if (error) throw new Error(`请求失败`);
        const obj = JSON.parse(data);
            try{
                username1=obj['mineinfo']['screen_name'];
                returnmsg['issuccess']=true;
                returnmsg['username']=username1;
                taskListMsg='获取成功';

            } catch(error){

                taskListMsg='获取失败';
                returnmsg['errmsg']=obj['errmsg'];



            }

      } catch (e) {
        taskListMsg = `${e.message || e} ‼️`;
        console.log('错误');
        console.log(taskListMsg);
        console.log(response);
      }

        console.log('用户名:'+username1);

      resolve(returnmsg);
    })
  })


}





// # 获取get_since_id
function get_since_id(params, headers){
  return new Promise(resolve => {
      var URL = {
            url:API_URL+"?"+params,
            headers:headers1
      }

    $nobyda.get(URL, function (error, response, data) {
    var username='';
    var obj={};
      const Details = LogDetails ? `msg:\n${data || error}` : '';
      try {
        if (error) throw new Error(`请求失败`);

        obj = JSON.parse(data);
        console.log('测试obj');
        console.log(obj);
      } catch (e) {
        // taskListMsg = `${e.message || e} ‼️`;
        console.log('错误');
        console.log(taskListMsg);
      }
        console.log('since_id 完成');
      var since_id = obj["cardlistInfo"]["since_id"];

      console.log(since_id);

      resolve();
    })
  })











}




// # 获取超话列表1
function get_topics(params, headers1,maxRetries = 3) {
    return new Promise(async (resolve, reject) => {
        const attemptFetch = async (retryCount = 0) => {
          const baseDelay = 10000; // 普通错误重试基础延迟
          const rateLimitDelay = 15000; // 被限流(418)时的重试基础延迟

            try {

                var URL = {
                    url: API_URL + '?' + params,
                    headers: headers1
                }

                const response = await new Promise((innerResolve, innerReject) => {
                    $nobyda.get(URL, function(error, response, data) {
                        if (error) {
                            innerReject(error);
                        } else {
                            innerResolve({response, data});
                        }
                    });
                });

                const {response: res, data} = response;
                if (res.statusCode === 418) {
                    const e = new Error('HTTP错误: 418(请求过于频繁)');
                    e.isRateLimited = true;
                    throw e;
                }
                if (res.statusCode !== 200) {
                    throw new Error(`HTTP错误: ${res.statusCode}`);
                }

                const datas = JSON.parse(data);
                if (!datas['cardlistInfo'] || !datas['cards']) {
                    const errno = datas['errno'];
                    const errmsg = datas['errmsg'] || '';
                    // Cookie失效/需重新登录: 重试无意义, 直接返回失败
                    if (errno == -100 || /重新登录|登录保护|修改过密码/.test(errmsg)) {
                        console.error(`接口鉴权失败(errno:${errno}): ${errmsg}`);
                        resolve({'msg': '获取失败', 'topic': [], 'since_id': '', 'errmsg': errmsg, 'fatal': true});
                        return;
                    }
                    const e = new Error(`接口返回异常(errno:${errno}): ${errmsg}`);
                    if (/频繁|稍后|限制|封/.test(errmsg)) e.isRateLimited = true;
                    throw e;
                }
                const cards = datas['cards'];
                const since_id1 = datas['cardlistInfo']['since_id'];
                const topics = [];

                for (let key in cards) {
                    if (cards[key]['card_type'] == '11') {
                        var card_group = cards[key]["card_group"];
                        for (let key2 in card_group) {
                            if (card_group[key2]['card_type'] == '8') {
                                var sign_action = null;
                                if (card_group[key2]['buttons'].length > 0) {
                                    var button = card_group[key2]["buttons"][0];
                                    if (button['params']) {
                                        sign_action = button["params"]["action"];
                                    }
                                }
                                var topic = {
                                    "title": card_group[key2]["title_sub"],
                                    "desc": card_group[key2]["desc1"],
                                    "sign_status": card_group[key2]["buttons"][0]['name'],
                                    "sign_action": sign_action
                                }
                                topics.push(topic);
                            }
                        }
                    }
                }

                var output = '';
                for (let key in topics) {
                    output += '超话标题:' + topics[key]['title'] + ',状态:' + topics[key]['sign_status'] + '\n';
                }
                console.log(output);
                resolve({'msg':'获取成功','topic':topics,'since_id':since_id1});

            } catch (error) {
                console.error('请求或解析出错:', error.message || error);
                if (retryCount >= maxRetries) {
                    console.log(`已达到最大重试次数${maxRetries}次，停止重试`);
                    resolve({'msg': '获取失败', 'topic': [], 'since_id': ''});
                    return;
                }

                const base = error.isRateLimited ? rateLimitDelay : baseDelay;
                const delay = base * Math.pow(2, retryCount);
                console.log(`第${retryCount + 1}次重试，等待${delay}ms`);
                await new Promise(resolve => setTimeout(resolve, delay));
                return await attemptFetch(retryCount + 1);
            }
        };

        await attemptFetch();
    });
}
// # 超话签到
function sign_topic(title, action, params) {
  return new Promise((resolve, reject) => {
    const REQUEST_TIMEOUT = 15000; // 15秒超时
    const message = "";
    action = action.replace('/2/page/button?', '&');
    const URL = {
        url: SIGN_URL + "?" + params + action,
        headers: headers1,
        timeout: REQUEST_TIMEOUT
    }

    // 记录请求开始时间
    const startTime = Date.now();
    let isTimeout = false;
    const timeoutId = setTimeout(() => {
        isTimeout = true;
        resolve(`超话标题:${title}，状态:签到失败！(请求超时 ${REQUEST_TIMEOUT/1000}秒)`);
    }, REQUEST_TIMEOUT);

    $nobyda.get(URL, function (errormsg, response, data) {
        clearTimeout(timeoutId);
        if (isTimeout) return;

        // 计算请求耗时
        const requestTime = Date.now() - startTime;
        const logPrefix = `[${title}][${requestTime}ms]`;

        if (errormsg !== null) {
            const errorType = errormsg.includes('timeout') ? '请求超时' : 
                            errormsg.includes('ECONNREFUSED') ? '连接被拒绝' : 
                            errormsg.includes('ENOTFOUND') ? 'DNS解析失败' : '网络错误';
            console.log(`${logPrefix} 签到失败: ${errorType} - ${errormsg}`);
            const error_output = `超话标题:${title}，状态:签到失败！(${errorType}: ${errormsg})`;
            resolve(error_output);
        } else if (response.statusCode == 200) {
            try {
                const datas = JSON.parse(data);
                if (datas['msg'] == '已签到') {
                    const qd_output = `超话标题:${title}，状态:签到成功！`;
                    console.log(`${logPrefix} ${qd_output}`);
                    resolve(qd_output);
                } else {
                    const fail_output = `超话标题:${title}，状态:签到失败！(${datas['msg']})`;
                    console.log(`${logPrefix} 签到失败: ${datas['msg']}`);
                    resolve(fail_output);
                }
            } catch (e) {
                const parse_error = `超话标题:${title}，状态:签到失败！(解析响应失败: ${e.message})`;
                console.log(`${logPrefix} 解析响应失败:`, e);
                resolve(parse_error);
            }
        } else {
            const statusText = response.statusCode >= 500 ? '服务器错误' : 
                              response.statusCode >= 400 ? '客户端错误' : '未知错误';
            const status_error = `超话标题:${title}，状态:签到失败！(${statusText} - HTTP状态码:${response.statusCode})`;
            console.log(`${logPrefix} ${statusText}`);
            resolve(status_error);
        }
    });
  });
}

// 批量并发签到
async function batchSignTopics(topics, params, batchSize = 10) {
  let failureRate = 0;
  const MIN_BATCH_SIZE = 2;//最小
  const MAX_BATCH_SIZE = 10;//最大

    // 从本地存储读取上次的批次大小和时间戳
    const savedData = $nobyda.read('WB_BATCH_SIZE_DATA');
    let dynamicBatchSize = batchSize;
    if (savedData) {
        try {
            const data = JSON.parse(savedData);
            // 检查数据是否在96小时内
            if (Date.now() - data.timestamp < 96 * 60 * 60 * 1000) {
                // 动态设置批次大小，确保不超过最大限制
                dynamicBatchSize = data.batchSize > MAX_BATCH_SIZE ? MAX_BATCH_SIZE : data.batchSize;
                
                console.log(`使用已保存的批次大小: ${dynamicBatchSize}`);
            }
        } catch (e) {
            console.log('读取保存的批次大小失败:', e);
        }
    }



    // 过滤出需要签到的超话
    const topicsToSign = topics.filter(topic => topic.sign_action !== null);
    let results = [];
    let processedCount = 0; // 添加已处理计数器
    let failedCount = 0;

    while (processedCount < topicsToSign.length) {
        const remainingTopics = topicsToSign.length - processedCount;
        const currentBatchSize = Math.min(dynamicBatchSize, remainingTopics);
        const batch = topicsToSign.slice(processedCount, processedCount + currentBatchSize);
        
        console.log(`处理第 ${Math.floor(processedCount/dynamicBatchSize) + 1}/${Math.ceil(topicsToSign.length/dynamicBatchSize)} 批签到请求...`);

        const batchPromises = batch.map(topic => {
            if (topic.sign_action) {
                return retryOperation(() => sign_topic(topic.title, topic.sign_action, params), retry)
                    .then(result => {
                        if (result.includes('签到失败')) {
                            failedCount++;
                            throw new Error(result);
                        }
                        return result;
                    })
                    .catch(error => {
                        console.log(`签到失败 (${topic.title}):`, error);
                        return `超话标题:${topic.title}，状态:签到失败！(${error})`;
                    });
            }
            return Promise.resolve(`超话标题:${topic.title}，状态:跳过（无签到操作）`);
        });
        
        try {
            const batchResults = await Promise.all(batchPromises);
            results = results.concat(batchResults.filter(r => r));
            processedCount += currentBatchSize; // 更新已处理数量
            console.log(`当前批次签到完成，已处理 ${processedCount}/${topicsToSign.length} 个超话`);

            // 计算失败率并动态调整批次大小
            failureRate = failedCount / processedCount;
            if (failureRate > 0.3 && dynamicBatchSize > MIN_BATCH_SIZE) {
                dynamicBatchSize = Math.max(MIN_BATCH_SIZE, dynamicBatchSize - 1);
                console.log(`失败率较高，减小批次大小至: ${dynamicBatchSize}`);
            } else if (failureRate < 0.1 && dynamicBatchSize < MAX_BATCH_SIZE) {
                dynamicBatchSize = Math.min(MAX_BATCH_SIZE, dynamicBatchSize + 1);
                console.log(`失败率较低，增加批次大小至: ${dynamicBatchSize}`);
            }

            // 保存当前的批次大小和时间戳
            $nobyda.write(JSON.stringify({
                batchSize: dynamicBatchSize,
                timestamp: Date.now()
            }), 'WB_BATCH_SIZE_DATA');

        } catch (error) {
            console.log(`当前批次处理失败:`, error);
            failedCount++;
        }
        
        // 根据失败率动态调整请求间隔
        const delayTime = failureRate > 0.2 ? 2000 : 100;
        if (processedCount + dynamicBatchSize < topicsToSign.length) {
            await new Promise(resolve => setTimeout(resolve, delayTime));
        }
    }

    console.log(`所有批次处理完成，总失败率: ${(failureRate * 100).toFixed(2)}%`);
    return results;
}

// 增强的重试机制
async function retryOperation(operation, maxRetries, delay = retry_time) {
    const errors = [];
    let lastError = null;
    let exponentialDelay = delay;

    for (let i = 0; i < maxRetries; i++) {
        try {
            const result = await operation();
            if (result === '获取失败') {
                lastError = new Error('获取数据失败');
                errors.push({ attempt: i + 1, error: '获取数据失败', timestamp: new Date().toISOString() });
            } else if (result.includes('签到失败')) {
                lastError = new Error(result);
                errors.push({ attempt: i + 1, error: result, timestamp: new Date().toISOString() });
            } else {
                return result;
            }
        } catch (error) {
            lastError = error;
            errors.push({ attempt: i + 1, error: error.message, timestamp: new Date().toISOString() });
            console.log(`操作失败，第${i + 1}次重试，错误信息：${error.message}`);
        }

        if (i < maxRetries - 1) {
            // 指数退避策略
            // 如果是HTTP 418状态码（请求过快），等待至少10秒
            if (lastError && lastError.message.includes('418')) {
                exponentialDelay = Math.max(10000, delay * Math.pow(2, i));
            } else {
                exponentialDelay = Math.min(delay * Math.pow(2, i), 10000);
            }
            console.log(`等待${exponentialDelay/1000}秒后进行下一次重试...`);
            await new Promise(resolve => setTimeout(resolve, exponentialDelay));
        }
    }

    // 记录详细的错误信息
    const errorLog = {
        totalAttempts: maxRetries,
        errors: errors,
        finalError: lastError?.message || '未知错误'
    };
    console.log('重试失败详细信息:', JSON.stringify(errorLog, null, 2));

    return `重试${maxRetries}次后仍然失败: ${lastError?.message || '未知错误'}`;
}

function GetCookie() {
  if (!$request.url.includes("weibo.cn") || $request.url.includes("fid=")) {
    // $nobyda.notify(`写入微博Cookie失败`, "", "请更新脚本配置(URL正则/MITM)");
    return
  }

  var CKA = $request.url;//当前请求cookie
  var Weibo = CKA && CKA.includes("gsid=") && CKA;//看cookie是否包含值
  var RA = $nobyda.read("CookieWeiBo")//老的cookie
  if (CKA && Weibo) {
    if (RA != CKA) {
      var OldTime = $nobyda.read("CookieWeiBoTime")
        //写入COOKIE
      if (!$nobyda.write(Weibo, "CookieWeiBo")) {
        $nobyda.notify(`${RA ? `更新` : `首次写入`}微博超话签到Cookie失败‼️`, "", "")
      } else {
            //秒
        if (!OldTime || OldTime && (Date.now() - OldTime) / 1000 >=1) {
          $nobyda.write(JSON.stringify(Date.now()), "CookieWeiBoTime")
          $nobyda.notify(`${RA ? `更新` : `首次写入`}微博超话签到Cookie成功 🎉`, "", "")
        } else {
          console.log(`\n更新微博超话Cookie成功! 🎉\n检测到频繁通知, 已转为输出日志`)

        }
      }
    } else {
      console.log("\n微博超话-与本机储存Cookie相同, 跳过写入 ⚠️")
    }
  } else {
    $nobyda.notify(`微博超话`, "", "写入Cookie失败，关键值缺失 ⚠️")
  }
}






//感谢NobyDa 提供 github:https://github.com/NobyDa
function nobyda() {
  const times = 0
  const start = Date.now()
  const isRequest = typeof $request != "undefined"
  const isSurge = typeof $httpClient != "undefined"
  const isQuanX = typeof $task != "undefined"
  const isLoon = typeof $loon != "undefined"
  const isJSBox = typeof $app != "undefined" && typeof $http != "undefined"
  const isNode = typeof require == "function" && !isJSBox;
  const node = (() => {
    if (isNode) {
      const request = require('request');
      const LocalStorage = require('node-localstorage').LocalStorage;
      const localStorage = new LocalStorage('./data');

      return ({
        request,localStorage
      })
    } else {
      return (null)
    }
  })()
  let barkQueue = []
  // Bark 推送: 开启 barkEnabled 且配置了 Bark Key 后, 所有环境(含 Node)都会额外发送 Bark 通知
  // barkKey 支持纯 device_key(如 ida8qr9...) 或完整推送链接(如 https://api.day.app/ida8qr9.../)
  // barkServer 可填服务端地址(如 https://api.day.app 或自建服务), 留空则使用官方地址
  const resolveBarkTarget = () => {
    let key = String(barkKey || '').trim()
    let server = String(barkServer || 'https://api.day.app').trim()
    const urlMatch = (url) => String(url).match(/^(https?:\/\/[^\/?#]+)(?:\/([^\/?#]+))?/i)
    if (/^https?:\/\//i.test(key)) {
      const m = urlMatch(key)
      if (m) {
        server = m[1]
        key = m[2] || ''
      }
    }
    if (/^https?:\/\//i.test(server)) {
      const m = urlMatch(server)
      if (m) {
        if (!key && m[2] && m[2].toLowerCase() !== 'push') key = m[2]
        server = m[1]
      }
    }
    return { server: server.replace(/\/+$/, ''), key: key.replace(/^\/+|\/+$/g, '') }
  }
  const barkPush = (title, subtitle, message) => {
    if (!barkEnabled) {
      log('Bark 通知未开启，跳过 Bark 推送')
      return
    }
    const target = resolveBarkTarget()
    if (!target.key) {
      log('Bark 通知已开启但未配置有效的 Bark Key，跳过 Bark 推送')
      return
    }
    const payload = {
      device_key: target.key,
      title: subtitle ? `${title} ${subtitle}` : String(title || ''),
      body: String(message || title || ''),
      group: '微博超话签到'
    }
    const task = new Promise(resolve => {
      post({
        url: target.server + '/push',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify(payload),
        timeout: 10000
      }, (error, response, body) => {
        if (error) {
          log('Bark 推送失败: ' + (error.message || error))
        } else if (response && response.statusCode !== 200) {
          log('Bark 推送失败: HTTP ' + response.statusCode + ' ' + String(body || '').slice(0, 200))
        } else if (body && String(body).indexOf('"code":200') === -1) {
          log('Bark 推送异常: ' + String(body).slice(0, 200))
        } else {
          log('Bark 推送成功')
        }
        resolve()
      })
    })
    barkQueue.push(task)
  }
  // 等待 Bark 推送完成(最多10秒), 避免 $done() 提前结束导致推送丢失
  const waitBark = () => Promise.race([
    Promise.all(barkQueue),
    new Promise(resolve => setTimeout(resolve, 10000))
  ])
  const notify = (title, subtitle, message) => {
    if (isQuanX) $notify(title, subtitle, message)
    if (isSurge) $notification.post(title, subtitle, message)
    if (isNode) log('\n' + title + '\n' + subtitle + '\n' + message)
    if (isJSBox) $push.schedule({
      title: title,
      body: subtitle ? subtitle + "\n" + message : message
    })
    barkPush(title, subtitle, message)
  }
  const write = (value, key) => {
    if (isQuanX) return $prefs.setValueForKey(value, key)
    if (isSurge) return $persistentStore.write(value, key)
    if (isNode) return node.localStorage.setItem(key, value)

  }

  const read = (key) => {
    if (isQuanX) return $prefs.valueForKey(key)
    if (isSurge) return $persistentStore.read(key)
    if (isNode) return node.localStorage.getItem(key)
  }
  const adapterStatus = (response) => {
    if (response) {
      if (response.status) {
        response["statusCode"] = response.status
      } else if (response.statusCode) {
        response["status"] = response.statusCode
      }
    }
    return response
  }
  const get = (options, callback) => {
    if (isQuanX) {
      if (typeof options == "string") options = {
        url: options
      }
      options["method"] = "GET"
      $task.fetch(options).then(response => {
        callback(null, adapterStatus(response), response.body)
      }, reason => callback(reason.error, null, null))
    }
    if (isSurge) $httpClient.get(options, (error, response, body) => {
      callback(error, adapterStatus(response), body)
    })
    if (isNode) {

      node.request(options, (error, response, body) => {
        callback(error, adapterStatus(response), body)
      })
    }
    if (isJSBox) {
      if (typeof options == "string") options = {
        url: options
      }
      options["header"] = options["headers"]
      options["handler"] = function (resp) {
        let error = resp.error;
        if (error) error = JSON.stringify(resp.error)
        let body = resp.data;
        if (typeof body == "object") body = JSON.stringify(resp.data);
        callback(error, adapterStatus(resp.response), body)
      };
      $http.get(options);
    }
  }
  const post = (options, callback) => {
    if (isQuanX) {
      if (typeof options == "string") options = {
        url: options
      }
      options["method"] = "POST"
      $task.fetch(options).then(response => {
        callback(null, adapterStatus(response), response.body)
      }, reason => callback(reason.error, null, null))
    }
    if (isSurge) {
      options.headers['X-Surge-Skip-Scripting'] = false
      $httpClient.post(options, (error, response, body) => {
        callback(error, adapterStatus(response), body)
      })
    }
    if (isNode) {
      node.request.post(options, (error, response, body) => {
        callback(error, adapterStatus(response), body)
      })
    }
    if (isJSBox) {
      if (typeof options == "string") options = {
        url: options
      }
      options["header"] = options["headers"]
      options["handler"] = function (resp) {
        let error = resp.error;
        if (error) error = JSON.stringify(resp.error)
        let body = resp.data;
        if (typeof body == "object") body = JSON.stringify(resp.data)
        callback(error, adapterStatus(resp.response), body)
      }
      $http.post(options);
    }
  }






  const log = (message) => console.log(message)
  const time = () => {
    const end = ((Date.now() - start) / 1000).toFixed(2)
    return console.log('\n签到用时: ' + end + ' 秒')
  }

  const wait = (time) =>{
      return new Promise((resolve) => setTimeout(resolve, time));
  }


  const sleep = (delay)=> {
    var start = (new Date()).getTime();
    while((new Date()).getTime() - start < delay) {
      // console.log('测试212');
        continue;
    }
}



  const done = (value = {}) => {
    if (isQuanX) return $done(value)
    if (isSurge) isRequest ? $done(value) : $done()
  }
  return {
    isRequest,
    isNode,
    notify,
    write,
    read,
    get,
    post,
    log,
    time,
    times,
      wait,
      sleep,
    waitBark,
    done
  }
};



function urlParamsToJson(url) {
  const params = {};

  if (url.indexOf('?') !== -1) {
    var queryString = url.split('?')[1];
    const paramList = queryString.split('&');
    paramList.reduce((acc, param) => {
      const [key, value] = param.split('=');
      acc[key] = decodeURIComponent(value);
      return acc;
    }, params);
  }
 var return_msg={
      json:params,
     jsonstr:JSON.stringify(params),
     str: queryString
 }
  // return JSON.stringify(params);
  return return_msg;
}


function jsonToUrlParams(json) {
    return Object.keys(json).map(function(key) {
        return encodeURIComponent(key) + '=' +
            encodeURIComponent(json[key]);
    }).join('&');
}


function ParamsJsonUpdate(json1){
     var return_msg={
      json:json1['json'],
     jsonstr:JSON.stringify(json1['json']),
     str: jsonToUrlParams(json1['json'])
 }
 return return_msg

}



function k(e, t) {
  var a = arguments.length > 2 && void 0 !== arguments[2] ? arguments[2] : {}
    , n = a.split
    , c = void 0 === n ? "|" : n
    , r = a.sort
    , s = void 0 === r || r
    , o = a.splitSecretKey
    , i = void 0 !== o && o
    , l = s ? Object.keys(t).sort() : Object.keys(t)
    , u = l.map((function (e) {
      return "".concat(e, "=").concat(t[e])
    }
    )).join(c) + (i ? c : "") + e;
  return md5(u)
}

// Modified from https://github.com/blueimp/JavaScript-MD5
function md5(string) { function RotateLeft(lValue, iShiftBits) { return (lValue << iShiftBits) | (lValue >>> (32 - iShiftBits)) } function AddUnsigned(lX, lY) { var lX4, lY4, lX8, lY8, lResult; lX8 = (lX & 0x80000000); lY8 = (lY & 0x80000000); lX4 = (lX & 0x40000000); lY4 = (lY & 0x40000000); lResult = (lX & 0x3FFFFFFF) + (lY & 0x3FFFFFFF); if (lX4 & lY4) { return (lResult ^ 0x80000000 ^ lX8 ^ lY8) } if (lX4 | lY4) { if (lResult & 0x40000000) { return (lResult ^ 0xC0000000 ^ lX8 ^ lY8) } else { return (lResult ^ 0x40000000 ^ lX8 ^ lY8) } } else { return (lResult ^ lX8 ^ lY8) } } function F(x, y, z) { return (x & y) | ((~x) & z) } function G(x, y, z) { return (x & z) | (y & (~z)) } function H(x, y, z) { return (x ^ y ^ z) } function I(x, y, z) { return (y ^ (x | (~z))) } function FF(a, b, c, d, x, s, ac) { a = AddUnsigned(a, AddUnsigned(AddUnsigned(F(b, c, d), x), ac)); return AddUnsigned(RotateLeft(a, s), b) }; function GG(a, b, c, d, x, s, ac) { a = AddUnsigned(a, AddUnsigned(AddUnsigned(G(b, c, d), x), ac)); return AddUnsigned(RotateLeft(a, s), b) }; function HH(a, b, c, d, x, s, ac) { a = AddUnsigned(a, AddUnsigned(AddUnsigned(H(b, c, d), x), ac)); return AddUnsigned(RotateLeft(a, s), b) }; function II(a, b, c, d, x, s, ac) { a = AddUnsigned(a, AddUnsigned(AddUnsigned(I(b, c, d), x), ac)); return AddUnsigned(RotateLeft(a, s), b) }; function ConvertToWordArray(string) { var lWordCount; var lMessageLength = string.length; var lNumberOfWords_temp1 = lMessageLength + 8; var lNumberOfWords_temp2 = (lNumberOfWords_temp1 - (lNumberOfWords_temp1 % 64)) / 64; var lNumberOfWords = (lNumberOfWords_temp2 + 1) * 16; var lWordArray = Array(lNumberOfWords - 1); var lBytePosition = 0; var lByteCount = 0; while (lByteCount < lMessageLength) { lWordCount = (lByteCount - (lByteCount % 4)) / 4; lBytePosition = (lByteCount % 4) * 8; lWordArray[lWordCount] = (lWordArray[lWordCount] | (string.charCodeAt(lByteCount) << lBytePosition)); lByteCount++ } lWordCount = (lByteCount - (lByteCount % 4)) / 4; lBytePosition = (lByteCount % 4) * 8; lWordArray[lWordCount] = lWordArray[lWordCount] | (0x80 << lBytePosition); lWordArray[lNumberOfWords - 2] = lMessageLength << 3; lWordArray[lNumberOfWords - 1] = lMessageLength >>> 29; return lWordArray }; function WordToHex(lValue) { var WordToHexValue = "", WordToHexValue_temp = "", lByte, lCount; for (lCount = 0; lCount <= 3; lCount++) { lByte = (lValue >>> (lCount * 8)) & 255; WordToHexValue_temp = "0" + lByte.toString(16); WordToHexValue = WordToHexValue + WordToHexValue_temp.substr(WordToHexValue_temp.length - 2, 2) } return WordToHexValue }; function Utf8Encode(string) { string = string.replace(/\r\n/g, "\n"); var utftext = ""; for (var n = 0; n < string.length; n++) { var c = string.charCodeAt(n); if (c < 128) { utftext += String.fromCharCode(c) } else if ((c > 127) && (c < 2048)) { utftext += String.fromCharCode((c >> 6) | 192); utftext += String.fromCharCode((c & 63) | 128) } else { utftext += String.fromCharCode((c >> 12) | 224); utftext += String.fromCharCode(((c >> 6) & 63) | 128); utftext += String.fromCharCode((c & 63) | 128) } } return utftext }; var x = Array(); var k, AA, BB, CC, DD, a, b, c, d; var S11 = 7, S12 = 12, S13 = 17, S14 = 22; var S21 = 5, S22 = 9, S23 = 14, S24 = 20; var S31 = 4, S32 = 11, S33 = 16, S34 = 23; var S41 = 6, S42 = 10, S43 = 15, S44 = 21; string = Utf8Encode(string); x = ConvertToWordArray(string); a = 0x67452301; b = 0xEFCDAB89; c = 0x98BADCFE; d = 0x10325476; for (k = 0; k < x.length; k += 16) { AA = a; BB = b; CC = c; DD = d; a = FF(a, b, c, d, x[k + 0], S11, 0xD76AA478); d = FF(d, a, b, c, x[k + 1], S12, 0xE8C7B756); c = FF(c, d, a, b, x[k + 2], S13, 0x242070DB); b = FF(b, c, d, a, x[k + 3], S14, 0xC1BDCEEE); a = FF(a, b, c, d, x[k + 4], S11, 0xF57C0FAF); d = FF(d, a, b, c, x[k + 5], S12, 0x4787C62A); c = FF(c, d, a, b, x[k + 6], S13, 0xA8304613); b = FF(b, c, d, a, x[k + 7], S14, 0xFD469501); a = FF(a, b, c, d, x[k + 8], S11, 0x698098D8); d = FF(d, a, b, c, x[k + 9], S12, 0x8B44F7AF); c = FF(c, d, a, b, x[k + 10], S13, 0xFFFF5BB1); b = FF(b, c, d, a, x[k + 11], S14, 0x895CD7BE); a = FF(a, b, c, d, x[k + 12], S11, 0x6B901122); d = FF(d, a, b, c, x[k + 13], S12, 0xFD987193); c = FF(c, d, a, b, x[k + 14], S13, 0xA679438E); b = FF(b, c, d, a, x[k + 15], S14, 0x49B40821); a = GG(a, b, c, d, x[k + 1], S21, 0xF61E2562); d = GG(d, a, b, c, x[k + 6], S22, 0xC040B340); c = GG(c, d, a, b, x[k + 11], S23, 0x265E5A51); b = GG(b, c, d, a, x[k + 0], S24, 0xE9B6C7AA); a = GG(a, b, c, d, x[k + 5], S21, 0xD62F105D); d = GG(d, a, b, c, x[k + 10], S22, 0x2441453); c = GG(c, d, a, b, x[k + 15], S23, 0xD8A1E681); b = GG(b, c, d, a, x[k + 4], S24, 0xE7D3FBC8); a = GG(a, b, c, d, x[k + 9], S21, 0x21E1CDE6); d = GG(d, a, b, c, x[k + 14], S22, 0xC33707D6); c = GG(c, d, a, b, x[k + 3], S23, 0xF4D50D87); b = GG(b, c, d, a, x[k + 8], S24, 0x455A14ED); a = GG(a, b, c, d, x[k + 13], S21, 0xA9E3E905); d = GG(d, a, b, c, x[k + 2], S22, 0xFCEFA3F8); c = GG(c, d, a, b, x[k + 7], S23, 0x676F02D9); b = GG(b, c, d, a, x[k + 12], S24, 0x8D2A4C8A); a = HH(a, b, c, d, x[k + 5], S31, 0xFFFA3942); d = HH(d, a, b, c, x[k + 8], S32, 0x8771F681); c = HH(c, d, a, b, x[k + 11], S33, 0x6D9D6122); b = HH(b, c, d, a, x[k + 14], S34, 0xFDE5380C); a = HH(a, b, c, d, x[k + 1], S31, 0xA4BEEA44); d = HH(d, a, b, c, x[k + 4], S32, 0x4BDECFA9); c = HH(c, d, a, b, x[k + 7], S33, 0xF6BB4B60); b = HH(b, c, d, a, x[k + 10], S34, 0xBEBFBC70); a = HH(a, b, c, d, x[k + 13], S31, 0x289B7EC6); d = HH(d, a, b, c, x[k + 0], S32, 0xEAA127FA); c = HH(c, d, a, b, x[k + 3], S33, 0xD4EF3085); b = HH(b, c, d, a, x[k + 6], S34, 0x4881D05); a = HH(a, b, c, d, x[k + 9], S31, 0xD9D4D039); d = HH(d, a, b, c, x[k + 12], S32, 0xE6DB99E5); c = HH(c, d, a, b, x[k + 15], S33, 0x1FA27CF8); b = HH(b, c, d, a, x[k + 2], S34, 0xC4AC5665); a = II(a, b, c, d, x[k + 0], S41, 0xF4292244); d = II(d, a, b, c, x[k + 7], S42, 0x432AFF97); c = II(c, d, a, b, x[k + 14], S43, 0xAB9423A7); b = II(b, c, d, a, x[k + 5], S44, 0xFC93A039); a = II(a, b, c, d, x[k + 12], S41, 0x655B59C3); d = II(d, a, b, c, x[k + 3], S42, 0x8F0CCC92); c = II(c, d, a, b, x[k + 10], S43, 0xFFEFF47D); b = II(b, c, d, a, x[k + 1], S44, 0x85845DD1); a = II(a, b, c, d, x[k + 8], S41, 0x6FA87E4F); d = II(d, a, b, c, x[k + 15], S42, 0xFE2CE6E0); c = II(c, d, a, b, x[k + 6], S43, 0xA3014314); b = II(b, c, d, a, x[k + 13], S44, 0x4E0811A1); a = II(a, b, c, d, x[k + 4], S41, 0xF7537E82); d = II(d, a, b, c, x[k + 11], S42, 0xBD3AF235); c = II(c, d, a, b, x[k + 2], S43, 0x2AD7D2BB); b = II(b, c, d, a, x[k + 9], S44, 0xEB86D391); a = AddUnsigned(a, AA); b = AddUnsigned(b, BB); c = AddUnsigned(c, CC); d = AddUnsigned(d, DD) } var temp = WordToHex(a) + WordToHex(b) + WordToHex(c) + WordToHex(d); return temp.toLowerCase() }

function w() {
  var e = arguments.length > 0 && void 0 !== arguments[0] ? arguments[0] : {}
    , t = [];
  return Object.keys(e).forEach((function (a) {
    t.push("".concat(a, "=").concat(e[a]))
  }
  )),
    t.join("&")
}
