@rem Gradle Wrapper batch script for RIM AZUMI Android project.
@if "%DEBUG%"=="" @echo off
setlocal enabledelayedexpansion

set "APP_HOME=%~dp0"
set "WRAPPER_JAR=%APP_HOME%gradle\wrapper\gradle-wrapper.jar"

if defined JAVA_HOME (
    set "JAVACMD=%JAVA_HOME%\bin\java.exe"
) else (
    set "JAVACMD=java.exe"
)

if not exist "%WRAPPER_JAR%" (
    where gradle >nul 2>nul
    if %errorlevel%==0 (
        echo gradle-wrapper.jar not found; using installed gradle directly.
        gradle -p "%APP_HOME%." %*
        exit /b %errorlevel%
    )
    echo ERROR: Missing %WRAPPER_JAR%. Run "gradle wrapper --gradle-version 8.11.1" inside android\ or open in Android Studio.
    exit /b 1
)

"%JAVACMD%" -Xmx64m -Xms64m -Dorg.gradle.appname=gradlew -classpath "%WRAPPER_JAR%" org.gradle.wrapper.GradleWrapperMain %*
exit /b %errorlevel%
