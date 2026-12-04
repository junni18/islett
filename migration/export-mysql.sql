SET time_zone = '+00:00';
START TRANSACTION WITH CONSISTENT SNAPSHOT;
SELECT JSON_OBJECT('table','traffic','row',JSON_OBJECT(
  'day', DATE_FORMAT(day,'%Y-%m-%d'), 'page_views',page_views, 'download_requests',download_requests)) FROM islet_daily_traffic;
SELECT JSON_OBJECT('table','orders','row',JSON_OBJECT(
  'id',id,'mode',mode,'email',email,'device_id',device_id,'amount',amount,'currency',currency,
  'session_id',session_id,'payment_id',payment_id,'license_key',license_key,
  'created_at',DATE_FORMAT(created_at,'%Y-%m-%dT%H:%i:%s.%fZ'),'paid_at',DATE_FORMAT(paid_at,'%Y-%m-%dT%H:%i:%s.%fZ'))) FROM islet_orders;
SELECT JSON_OBJECT('table','access','row',JSON_OBJECT('order_id',order_id,'browser_hash',LOWER(HEX(browser_hash)))) FROM islet_checkout_access;
SELECT JSON_OBJECT('table','licenses','row',JSON_OBJECT(
  'key_hash',LOWER(HEX(key_hash)),'mode',mode,'order_id',order_id,'device_id',device_id,
  'activated_at',DATE_FORMAT(activated_at,'%Y-%m-%dT%H:%i:%s.%fZ'),
  'checked_at',DATE_FORMAT(checked_at,'%Y-%m-%dT%H:%i:%s.%fZ'),'revoked_at',DATE_FORMAT(revoked_at,'%Y-%m-%dT%H:%i:%s.%fZ'))) FROM islet_online_licenses;
SELECT JSON_OBJECT('table','devices','row',JSON_OBJECT('key_hash',LOWER(HEX(key_hash)),'device_id',device_id)) FROM islet_license_devices;
SELECT JSON_OBJECT('table','mail','row',JSON_OBJECT(
  'order_id',order_id,'sender',sender,'recipient',recipient,'status',status,'attempts',attempts,'provider_id',provider_id,'last_error',last_error,
  'first_attempt_at',DATE_FORMAT(first_attempt_at,'%Y-%m-%dT%H:%i:%s.%fZ'),
  'next_attempt_at',DATE_FORMAT(next_attempt_at,'%Y-%m-%dT%H:%i:%s.%fZ'))) FROM islet_license_mail;
SELECT JSON_OBJECT('table','messages','row',JSON_OBJECT(
  'email',email,'subject',subject,'message',message,'created_at',DATE_FORMAT(created_at,'%Y-%m-%dT%H:%i:%s.%fZ'))) FROM islet_support_messages ORDER BY id;
COMMIT;
