#!/bin/sh
# Starts LiveKit with this server's public IP, which people's browsers connect to for voice and screens.
# Many home connections get a new IP now and then: it is checked every 2 minutes, and LiveKit starts again with
# the new one (a running call reconnects). PUBLIC_IP in .env sets it by hand and switches the check off.
find_ip() {
  for u in https://ifconfig.me/ip https://api.ipify.org https://ipv4.icanhazip.com; do
    ip=$(wget -q -T 10 -O - "$u" 2>/dev/null | tr -d ' \r\n')
    echo "$ip" | grep -Eq '^([0-9]{1,3}\.){3}[0-9]{1,3}$' && { echo "$ip"; return 0; }
  done
  return 1
}
ip=$PUBLIC_IP
until [ -n "$ip" ]; do ip=$(find_ip) || { echo "waiting for the internet (public IP not found yet)"; sleep 10; }; done
echo "public IP: $ip"
/livekit-server --config /etc/livekit.yaml --node-ip "$ip" &
pid=$!
trap 'kill $pid 2>/dev/null' TERM INT
t=0
while kill -0 $pid 2>/dev/null; do
  sleep 2 & wait $!
  t=$((t + 2))
  [ -z "$PUBLIC_IP" ] && [ $t -ge 120 ] || continue
  t=0
  new=$(find_ip) || continue
  [ "$new" = "$ip" ] || { echo "public IP changed from $ip to $new: starting again"; kill $pid; break; }
done
wait $pid
exit 1   # Docker starts it again (restart: unless-stopped)
