// 接口返回的文本只用于匹配固定提示，禁止把异常详情、地址或参数原样拼入页面。
const messages=new Map<string,string>([
 ['应用层计算最多允许 1999 行，请缩小筛选范围或改为数据库汇总','当前计算超过 1,999 行，请缩小筛选范围或改用数据库汇总'],
 ['交叉表过大，请缩小筛选范围或减少行列维度','交叉表过大，请减少维度或缩小筛选范围'],
 ['图表输出字段无权查看','缺少此图表需要的字段权限'],
 ['共享数据集字段已变化，请重新配置图表','共享数据集字段已变化，请联系设计者重新配置图表'],
 ['共享数据集参数已变化，请重新配置筛选条件','共享数据集参数已变化，请联系设计者重新配置条件'],
 ['外部数据集查询不可用','外部数据源暂不可用，请联系管理员核对连接及权限'],
 ['报表已更新，请重新打开','报表已更新，请重新打开报表'],
 ['文件读取已失效，请重新生成','文件读取已失效，请刷新后重新生成'],
 ['文件读取超出容量，请缩小筛选范围','文件读取超出容量，请缩小筛选范围'],
 ['报表查询超时，请缩小筛选范围','报表查询超时，请缩小时间或数据范围'],
 ['报表查询繁忙，请稍后重试','报表查询繁忙，请稍后重试'],
 ['导出结果超过 5000 条，请缩小筛选范围','导出超过 5,000 条，请缩小范围或使用后台导出'],
]);
export function reportHint(error:unknown):string|undefined{
 if(!error||typeof error!=='object')return;
 const e=error as {message?:string;code?:string;msg?:string;status?:number;response?:{status?:number;data?:{msg?:string;message?:string}}};
 const status=e.response?.status??e.status;
 if(status===408||status===504||e.code==='ETIMEDOUT'||e.code==='ECONNABORTED')return '报表查询超时，请缩小时间或数据范围';
 if(status===403)return '没有访问权限，请联系报表管理员';
 if(status===429)return '报表查询繁忙，请稍后重试';
 return messages.get(e.response?.data?.msg??e.response?.data?.message??e.msg??e.message??'');
}
