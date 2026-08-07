@echo off
REM ====================================================================
REM  Nexo Restaurant - deploy changes
REM
REM  Escribe simplemente:   desplegar
REM
REM  Este atajo existe porque Windows tiene bloqueada la ejecucion de
REM  scripts .ps1 y "desplegar.ps1" no arranca solo. Este archivo .cmd
REM  no esta bloqueado, y lanza el otro sin cambiar ninguna
REM  configuracion de seguridad de tu Windows.
REM ====================================================================
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0desplegar.ps1" %*
