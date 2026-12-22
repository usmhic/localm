#!/usr/bin/env bash
# One-time host hardening for the gateway server (deploy/gateway). Ubuntu/Debian.
#
#   sudo LAN=192.168.1.0/24 OLLAMA_IP=192.168.1.20 SSH_USER=me bash deploy/gateway/harden.sh
#
# ufw: deny incoming except 80/443 and SSH from the LAN. Docker: LocalM's network may reach
# only OLLAMA_IP:OLLAMA_PORT. fail2ban for SSH, key-only sshd, automatic security updates.
# SSH becomes reachable from LAN only: keep a session open until you have tested a new one.
set -euo pipefail
: "${LAN:?set LAN, e.g. 192.168.1.0/24}"
: "${OLLAMA_IP:?set OLLAMA_IP, the model machine}"
: "${SSH_USER:?set SSH_USER, the only account allowed to sign in over SSH}"
OLLAMA_PORT=${OLLAMA_PORT:-11434}
GW_NET=172.30.10.0/24   # LocalM's upstream network in compose.yml
echo "== packages"
apt-get update -qq
DEBIAN_FRONTEND=noninteractive apt-get install -y -qq ufw fail2ban unattended-upgrades >/dev/null

echo "== ufw (host ports)"
ufw --force reset >/dev/null
ufw default deny incoming
ufw default allow outgoing
ufw allow from "$LAN" to any port 22 proto tcp comment 'SSH from LAN only'
ufw limit from "$LAN" to any port 22 proto tcp
ufw allow 80/tcp  comment 'Caddy ACME/redirect'
ufw allow 443/tcp comment 'Caddy HTTPS'
ufw allow 443/udp comment 'Caddy HTTP/3'
ufw --force enable

echo "== Docker egress: LocalM may reach only Ollama + DNS (DOCKER-USER, persisted via ufw after.rules)"
AFTER=/etc/ufw/after.rules
sed -i '/# BEGIN localm-gateway/,/# END localm-gateway/d' "$AFTER"
cat >>"$AFTER" <<EOF
# BEGIN localm-gateway
*filter
:DOCKER-USER - [0:0]
-A DOCKER-USER -s $GW_NET -m conntrack --ctstate RELATED,ESTABLISHED -j RETURN
-A DOCKER-USER -s $GW_NET -d $OLLAMA_IP -p tcp --dport $OLLAMA_PORT -j RETURN
-A DOCKER-USER -s $GW_NET -d $GW_NET -j RETURN
-A DOCKER-USER -s $GW_NET -j DROP
COMMIT
# END localm-gateway
EOF
ufw reload

echo "== fail2ban (sshd)"
cat >/etc/fail2ban/jail.d/sshd-local.conf <<EOF
[sshd]
enabled  = true
backend  = systemd
maxretry = 4
findtime = 10m
bantime  = 1h
EOF
systemctl enable --now fail2ban
systemctl restart fail2ban

echo "== sshd"
cat >/etc/ssh/sshd_config.d/90-hardening.conf <<EOF
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
AuthenticationMethods publickey
MaxAuthTries 3
LoginGraceTime 30
X11Forwarding no
AllowAgentForwarding no
AllowTcpForwarding local
AllowUsers $SSH_USER
EOF
sshd -t && systemctl reload ssh

echo "== automatic security updates"
dpkg-reconfigure -f noninteractive unattended-upgrades
systemctl enable --now unattended-upgrades

echo "== kernel network hardening"
cat >/etc/sysctl.d/90-hardening.conf <<EOF
net.ipv4.conf.all.rp_filter = 1
net.ipv4.conf.all.accept_redirects = 0
net.ipv4.conf.all.send_redirects = 0
net.ipv4.conf.all.accept_source_route = 0
net.ipv6.conf.all.accept_redirects = 0
net.ipv4.tcp_syncookies = 1
net.ipv4.icmp_echo_ignore_broadcasts = 1
EOF
sysctl --system >/dev/null

echo "== done"; ufw status verbose; iptables -S DOCKER-USER
