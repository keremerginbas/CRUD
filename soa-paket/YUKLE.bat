@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Degistirdiginiz dosyalar CANLI siteye yuklenecek. Vazgecmek icin pencereyi kapatin.
pause
tar -czf soa-gonder.tgz v2 paket sunucu
if errorlevel 1 goto hata
echo Sunucunun root sifresi sorulacak. Yazarken ekranda gorunmez.
ssh root@@SUNUCU@ "rm -rf /root/soa-gelen && mkdir -m 700 /root/soa-gelen && tar -xzf - -C /root/soa-gelen && bash /root/soa-gelen/sunucu/kabul.sh" < soa-gonder.tgz
del soa-gonder.tgz
pause
exit /b
:hata
echo HATA: paket hazirlanamadi.
pause
