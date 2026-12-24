<?php
declare(strict_types=1);

require_once __DIR__ . '/_guard.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: private, max-age=60, stale-while-revalidate=300');
header('X-Content-Type-Options: nosniff');
if(($_SERVER['REQUEST_METHOD']??'GET')==='OPTIONS'){http_response_code(204);exit;}
require_once __DIR__.'/bitrix-common.php';

function out(array $data,int $status=200):never{http_response_code($status);echo json_encode($data,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES);exit;}
function configPath():?string{
  $root=isset($_SERVER['DOCUMENT_ROOT'])?rtrim((string)$_SERVER['DOCUMENT_ROOT'],'/\\'):'';
  foreach(array_filter([dirname(__DIR__,3).'/private/bitrix-config.php',$root!==''?dirname($root).'/private/bitrix-config.php':null,dirname(__DIR__,2).'/private/bitrix-config.php']) as $p){if(is_file($p))return $p;}
  return null;
}
function cfg():array{
  $p=configPath();if(!$p)out(['ok'=>false,'error'=>'/private/bitrix-config.php bulunamadı.'],500);
  $c=require $p;if(!is_array($c)||empty($c['webhook_base']))out(['ok'=>false,'error'=>'webhook_base yapılandırılmamış.'],500);
  $c['webhook_base']=rtrim((string)$c['webhook_base'],'/').'/';
  date_default_timezone_set((string)($c['timezone']??'Europe/Istanbul'));
  return $c;
}
/* Bitrix istek sınırı (QUERY_LIMIT_EXCEEDED) gelirse hata vermek yerine bekleyip yeniden dener (1,2,3,4,4.. sn);
   $deadline (microtime) aşılacaksa vazgeçer. */
function callB(string $base,string $method,array $params=[],int $timeout=8,?float $deadline=null):array{
  $deadline??=microtime(true)+20.0;
  for($attempt=0;;$attempt++){
    $ch=curl_init($base.$method.'.json');
    curl_setopt_array($ch,[CURLOPT_POST=>true,CURLOPT_POSTFIELDS=>http_build_query($params),CURLOPT_RETURNTRANSFER=>true,CURLOPT_CONNECTTIMEOUT=>min(4,$timeout),CURLOPT_TIMEOUT=>$timeout,CURLOPT_SSL_VERIFYPEER=>true,CURLOPT_HTTPHEADER=>['Accept: application/json']]);
    $raw=curl_exec($ch);$err=curl_error($ch);$code=(int)curl_getinfo($ch,CURLINFO_RESPONSE_CODE);curl_close($ch);
    if($raw===false)throw new RuntimeException('Bitrix bağlantı hatası: '.$err);
    $d=json_decode((string)$raw,true);if(!is_array($d))throw new RuntimeException('Bitrix geçersiz yanıt döndürdü. HTTP '.$code);
    if(isset($d['error'])){
      $wait=min(4,$attempt+1);
      if((string)$d['error']==='QUERY_LIMIT_EXCEEDED'&&$attempt<12&&microtime(true)+$wait+1.0<$deadline){sleep($wait);continue;}
      throw new RuntimeException(($d['error']??'BITRIX_ERROR').': '.($d['error_description']??''));
    }
    return $d;
  }
}
function batch(string $base,array $cmd,int $timeout=8,?float $deadline=null):array{
  if(!$cmd)return [];
  $r=callB($base,'batch',['halt'=>0,'cmd'=>$cmd],$timeout,$deadline);
  return is_array($r['result']['result']??null)?$r['result']['result']:[];
}
function isoStart(string $ymd):string{return $ymd.'T00:00:00+03:00';}
function isoEnd(string $ymd):string{return $ymd.'T23:59:59+03:00';}
function cacheDir():string{$d=sys_get_temp_dir().'/xre-bitrix-calls-v6';if(!is_dir($d))@mkdir($d,0770,true);return $d;}
function cacheFile(array $parts):string{return cacheDir().'/'.hash('sha256',json_encode($parts)).'.json';}
function readJsonFile(string $f):?array{if(!is_file($f))return null;$j=json_decode((string)@file_get_contents($f),true);return is_array($j)?$j:null;}
/* Tek günün çağrılarını çeker. Dönen: [satırlar, tamam mı]. Yalnız panelin kullandığı alanlar saklanır. */
function fetchDayCalls(string $base,string $day,int $min,int $maxPages,float $deadline):array{
  static $keep=['ID','CALL_ID','PORTAL_USER_ID','PHONE_NUMBER','CALL_DURATION','CALL_START_DATE','CALL_TYPE','CALL_FAILED_CODE','CALL_FAILED_REASON','CRM_ENTITY_TYPE','CRM_ENTITY_ID','CRM_ACTIVITY_ID'];
  $filter=['>=CALL_START_DATE'=>isoStart($day),'<=CALL_START_DATE'=>isoEnd($day)];
  if($min>0)$filter['>=CALL_DURATION']=$min;
  $rows=[];$offset=0;
  for($page=0;$page<$maxPages;$page++){
    $remaining=(int)floor($deadline-microtime(true));if($remaining<2)return [$rows,false];
    $r=callB($base,'voximplant.statistic.get',['FILTER'=>$filter,'SORT'=>'CALL_START_DATE','ORDER'=>'DESC','start'=>$offset],min(8,$remaining),$deadline);
    $chunk=is_array($r['result']??null)?$r['result']:[];$total=(int)($r['total']??count($chunk));
    foreach($chunk as $row){$slim=[];foreach($keep as $k)$slim[$k]=$row[$k]??'';$rows[]=$slim;}
    if(count($chunk)<50||count($rows)>=$total)return [$rows,true];
    $offset+=50;
  }
  return [$rows,false];
}

$personel=xrePersonel();
$c=cfg();$base=$c['webhook_base'];
try{
  $today=(new DateTimeImmutable())->format('Y-m-d');
  $start=(string)($_GET['start_date']??(new DateTimeImmutable('-30 days'))->format('Y-m-d'));
  $end=(string)($_GET['end_date']??$today);
  $min=max(0,(int)($_GET['min_duration']??0));$force=($_GET['force']??'')==='1';
  if(!preg_match('/^\d{4}-\d{2}-\d{2}$/',$start)||!preg_match('/^\d{4}-\d{2}-\d{2}$/',$end))out(['ok'=>false,'error'=>'Tarih biçimi YYYY-MM-DD olmalı.'],400);
  $cache=cacheFile([$start,$end,$min]);$ttl=max(60,(int)($c['calls_cache_seconds']??300));
  $stale=null;if(is_file($cache)){$candidate=json_decode((string)file_get_contents($cache),true);if(is_array($candidate))$stale=$candidate;}
  if(!$force&&$stale!==null&&time()-filemtime($cache)<$ttl){header('X-XRE-Cache: HIT');out($stale);}
  $lock=fopen($cache.'.lock','c');
  if(!$lock||!flock($lock,LOCK_EX|LOCK_NB)){
    if($stale!==null){$stale['stale']=true;$stale['refresh_in_progress']=true;header('X-XRE-Cache: STALE-BUSY');out($stale);}
    out(['ok'=>false,'error'=>'Bitrix verisi hazırlanıyor, kısa süre sonra tekrar deneyin.'],503);
  }
  @ini_set('memory_limit','512M');
  $deadline=microtime(true)+90.0;$callsTruncated=false;$namesTruncated=false;
  $maxPages=max(1,(int)($c['max_call_pages']??200));
  /* Geçmiş günlerin çağrıları artık değişmez: gün bittikten sonra bir kez çekilir ve saklanır.
     Her yenilemede Bitrix'ten yalnızca bugün (ve henüz saklanmamış günler) istenir; böylece
     30 günü baştan taramak yerine birkaç istek yeterli olur ve istek sınırı tüketilmez. */
  $all=[];$total=0;$missingDays=0;
  $finalBefore=(new DateTimeImmutable('-2 hours'))->format('Y-m-d'); // gün bittikten 2 saat sonra kesinleşmiş sayılır (gece yarısını aşan çağrılar için pay)
  for($d=new DateTimeImmutable($end);$d->format('Y-m-d')>=$start;$d=$d->modify('-1 day')){
    $day=$d->format('Y-m-d');$dayFile=cacheFile(['day',$day,$min]);
    $rows=$day<$finalBefore?readJsonFile($dayFile):null;
    if($rows===null){
      if($deadline-microtime(true)<3){$callsTruncated=true;$missingDays++;continue;} // süre bitti: kalan günler sonraki yenilemede tamamlanır
      [$rows,$complete]=fetchDayCalls($base,$day,$min,$maxPages,$deadline);
      if(!$complete)$callsTruncated=true;
      elseif($day<$finalBefore)@file_put_contents($dayFile,json_encode($rows,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES),LOCK_EX);
    }
    $total+=count($rows);
    foreach($rows as $row)$all[]=$row;
  }
  /* İsim önbelleği: lead/kişi/firma ve kullanıcı adları her yenilemede yeniden sorulmaz.
     Bulunan ad 14 gün, bulunamayan 6 saat saklanır. Biçim: anahtar => [ad, zaman]. */
  $nameFile=cacheDir().'/names.json';$nameCache=readJsonFile($nameFile)??[];$nowTs=time();$nameDirty=false;
  $nameFresh=function(string $key) use (&$nameCache,$nowTs):bool{
    $e=$nameCache[$key]??null;if(!is_array($e))return false;
    return ($nowTs-(int)($e[1]??0))<((string)($e[0]??'')!==''?14*86400:6*3600);
  };
  $entityKeys=[];
  foreach($all as $r){$t=strtoupper((string)($r['CRM_ENTITY_TYPE']??''));$id=(string)($r['CRM_ENTITY_ID']??'');if($id!==''&&in_array($t,['LEAD','CONTACT','COMPANY'],true))$entityKeys[$t.':'.$id]=[$t,$id];}
  $todo=[];foreach($entityKeys as $key=>$pair)if(!$nameFresh($key))$todo[$key]=$pair;
  foreach(array_chunk($todo,50,true) as $chunk){
    $remaining=(int)floor($deadline-microtime(true));if($remaining<2){$namesTruncated=true;break;}
    $cmd=[];$map=[];$i=0;foreach($chunk as $key=>[$t,$id]){$alias='e'.$i++;$method=$t==='LEAD'?'crm.lead.get':($t==='CONTACT'?'crm.contact.get':'crm.company.get');$cmd[$alias]=$method.'?id='.rawurlencode((string)$id);$map[$alias]=$key;}
    try{$res=batch($base,$cmd,min(8,$remaining),$deadline);}catch(Throwable $e){error_log('CRM ad çözümleme hatası: '.$e->getMessage());$namesTruncated=true;break;}
    foreach($map as $alias=>$key){$v=$res[$alias]??null;$name='';if(is_array($v)){[$t,$id]=$entityKeys[$key];if($t==='CONTACT')$name=trim((string)($v['NAME']??'').' '.(string)($v['LAST_NAME']??''));else $name=trim((string)($v['TITLE']??''));}$nameCache[$key]=[$name,$nowTs];$nameDirty=true;}
  }
  $names=[];foreach($entityKeys as $key=>$_){$n=(string)($nameCache[$key][0]??'');if($n!=='')$names[$key]=$n;}
  // personel.json'da olmayan kullanıcı ID'lerini Bitrix'ten çöz (ad önbelleğiyle)
  $unknownUids=[];
  foreach($all as $r){$uid=(string)($r['PORTAL_USER_ID']??'');if($uid!==''&&$uid!=='0'&&!isset($personel[$uid]))$unknownUids[$uid]=true;}
  $uidTodo=[];foreach(array_keys($unknownUids) as $uid)if(!$nameFresh('U:'.$uid))$uidTodo[]=(string)$uid;
  foreach(array_chunk($uidTodo,50) as $chunk){
    $remaining=(int)floor($deadline-microtime(true));if($remaining<3)break;
    $cmd=[];$uidMap=[];
    foreach($chunk as $i=>$uid){$alias='u'.$i;$cmd[$alias]='user.get?ID='.rawurlencode($uid);$uidMap[$alias]=$uid;}
    try{
      $res=batch($base,$cmd,min(10,$remaining),$deadline);
      foreach($uidMap as $alias=>$uid){
        $v=$res[$alias]??null;$name='';
        $row=is_array($v)&&isset($v[0])?$v[0]:(is_array($v)?$v:null);
        if(is_array($row))$name=trim((string)($row['NAME']??'').' '.(string)($row['LAST_NAME']??''));
        $nameCache['U:'.$uid]=[$name,$nowTs];$nameDirty=true;
      }
    }catch(Throwable $e){error_log('Kullanıcı çözümleme hatası: '.$e->getMessage());break;}
  }
  foreach(array_keys($unknownUids) as $uid){$n=(string)($nameCache['U:'.$uid][0]??'');if($n!=='')$personel[(string)$uid]=$n;}
  if($nameDirty){
    foreach($nameCache as $k=>$e)if(!is_array($e)||($nowTs-(int)($e[1]??0))>14*86400)unset($nameCache[$k]);
    @file_put_contents($nameFile,json_encode($nameCache,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES),LOCK_EX);
  }

  $items=[];$byUser=[];
  foreach($all as $r){$uid=(string)($r['PORTAL_USER_ID']??'');$type=(int)($r['CALL_TYPE']??0);$failed=(string)($r['CALL_FAILED_CODE']??'');$et=strtoupper((string)($r['CRM_ENTITY_TYPE']??''));$eid=(string)($r['CRM_ENTITY_ID']??'');
    $typeLabel=[1=>'Giden',2=>'Gelen',3=>'Gelen (Yönlendirme)',4=>'Geri Arama',5=>'Bilgilendirme'][$type]??'Bilinmeyen';$result=$failed==='200'?'Başarılı':((string)($r['CALL_FAILED_REASON']??'')?:'Başarısız');
    $crmUrl=null;if($eid!==''){$part=$et==='LEAD'?'lead':($et==='CONTACT'?'contact':($et==='COMPANY'?'company':null));if($part)$crmUrl='https://xre.bitrix24.com.tr/crm/'.$part.'/details/'.rawurlencode($eid).'/';}
    $item=['id'=>(string)($r['ID']??''),'call_id'=>(string)($r['CALL_ID']??''),'employee_id'=>$uid,'employee_name'=>$personel[$uid]??('Kullanıcı #'.$uid),'phone_number'=>(string)($r['PHONE_NUMBER']??''),'call_duration'=>(int)($r['CALL_DURATION']??0),'call_start_date'=>(string)($r['CALL_START_DATE']??''),'call_type'=>(string)$type,'call_type_label'=>$typeLabel,'result_code'=>$failed,'result_label'=>$result,'crm_entity_type'=>$et,'crm_entity_id'=>$eid,'crm_name'=>$names[$et.':'.$eid]??'','crm_activity_id'=>(string)($r['CRM_ACTIVITY_ID']??''),'crm_url'=>$crmUrl];
    $items[]=$item;$byUser[$uid]=($byUser[$uid]??0)+1;
  }
  $payload=['ok'=>true,'source'=>'bitrix-telephony-live','generated_at'=>(new DateTimeImmutable())->format(DATE_ATOM),'filters'=>['start_date'=>$start,'end_date'=>$end,'min_duration'=>$min],'total'=>$total,'returned'=>count($items),'truncated'=>$callsTruncated||count($items)<$total,'budget_exhausted'=>$callsTruncated,'days_pending'=>$missingDays,'crm_names_incomplete'=>$namesTruncated,'by_user'=>$byUser,'items'=>$items];
  @file_put_contents($cache,json_encode($payload,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES),LOCK_EX);flock($lock,LOCK_UN);fclose($lock);header('X-XRE-Cache: MISS');out($payload);
}catch(Throwable $e){
  if(isset($lock)&&is_resource($lock)){flock($lock,LOCK_UN);fclose($lock);}
  if(isset($stale)&&is_array($stale)){$stale['stale']=true;$stale['refresh_error']='Yenileme başarısız';header('X-XRE-Cache: STALE-ERROR');out($stale);}
  out(['ok'=>false,'error'=>$e->getMessage(),'hint'=>'Webhook izinlerinde CRM ve Telefon/Telephony erişimini kontrol edin.'],502);
}
