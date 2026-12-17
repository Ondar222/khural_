import { env } from "@/src/env.js";
import React from "react";
import { Form, Input, Button, Alert, App } from "antd";
import { useAuth } from "../context/AuthContext.jsx";
import { useHashRoute } from "../Router.jsx";
import AccountInfo from "../components/AccountInfo.jsx";

export default function Login() {
  const { login, isAuthenticated, user } = useAuth();
  const { route, navigate } = useHashRoute();
  const { message } = App.useApp();
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState("");
  const [loginUser, setLoginUser] = React.useState(null);

  const isAdminUser = React.useCallback((u) => {
    const role = String(u?.role || "").toLowerCase().replace(/[\s-]+/g, "_");
    return Boolean(u?.admin) || ["admin","administrator","админ","администратор","superadmin","суперадмин","root","content_manager","contentmanager","full","fullaccess","news_editor","newseditor","news","editor_news"].includes(role);
  }, []);

  const nextPath = React.useMemo(() => {
    const q = String(route || "").split("?")[1] || "";
    const params = new URLSearchParams(q);
    const next = params.get("next") || "/";
    // Only allow in-app paths
    if (!next.startsWith("/") || next.startsWith("//")) return "/";
    return next;
  }, [route]);

  const targetAfterLogin = React.useMemo(() => {
    const u = loginUser || user;
    const isAdmin = isAdminUser(u);
    const role = String(u?.role || "").toLowerCase().replace(/[\s-]+/g, "_");
    const isNewsOnly = ["news_editor","newseditor","news","editor_news"].includes(role);
    // If explicit next is provided, honor it, except non-admins can't be sent to /admin.
    if (nextPath && nextPath !== "/") {
      if (!isAdmin && nextPath.startsWith("/admin")) return "/cabinet/account";
      if (isNewsOnly && nextPath.startsWith("/admin") && !nextPath.startsWith("/admin/news") && nextPath !== "/admin/profile") return "/admin/news";
      return nextPath;
    }
    if (isNewsOnly) return "/admin/news";
    return isAdmin ? "/admin" : "/cabinet/account";
  }, [nextPath, user, loginUser, isAdminUser]);

  const hasNavigatedRef = React.useRef(false);

  React.useEffect(() => {
    // Only auto-navigate if user just became authenticated and we haven't navigated yet
    if (isAuthenticated && !hasNavigatedRef.current && targetAfterLogin) {
      hasNavigatedRef.current = true;
      // Use setTimeout to ensure navigation happens after state updates
      setTimeout(() => {
        navigate(targetAfterLogin);
      }, 0);
    } else if (!isAuthenticated) {
      hasNavigatedRef.current = false;
    }
  }, [isAuthenticated, navigate, targetAfterLogin]);

  const onFinish = async (values) => {
    // Предотвращаем повторную отправку, если уже идет загрузка
    if (loading) return;

    setError("");
    setLoading(true);
    try {
      const res = await login({ ...values, email: values.email.trim() });
      if (res?.user) setLoginUser(res.user);
      // Показываем сообщение об успешном входе
      message.success("Вход выполнен успешно");
      // Navigation will happen automatically via useEffect when isAuthenticated becomes true
      // Убираем дублирующий navigate здесь - пусть срабатывает только через useEffect
    } catch (e) {
      let errorMessage = e?.message || "Ошибка входа";

      // Более понятные сообщения для пользователя
      if (e?.status === 403) {
        const rawServerMessage = e?.data?.message ?? e?.data?.error;
        const serverMessage = Array.isArray(rawServerMessage)
          ? rawServerMessage.join(", ").trim()
          : typeof rawServerMessage === "string"
            ? rawServerMessage.trim()
            : "";
        const hasSpecificReason =
          serverMessage && !/^(forbidden|request failed: 403)$/i.test(serverMessage);
        errorMessage = hasSpecificReason
          ? `Нет доступа: ${serverMessage}`
          : "Сервер отклонил вход (403). Аккаунт может быть заблокирован или вход ограничен. Обратитесь к администратору.";
      } else if (e?.status === 401) {
        errorMessage = "Неверный email или пароль. Проверьте правильность введенных данных.";
      } else if (e?.status === 405) {
        errorMessage = "Ошибка подключения к серверу. Пожалуйста, обратитесь к администратору.";
      } else if (e?.status === 0 || e?.networkError) {
        errorMessage = "Не удалось подключиться к серверу. Проверьте подключение к интернету.";
      } else if (errorMessage.includes("VITE_API_BASE_URL") || errorMessage.includes("API base URL")) {
        errorMessage = "Ошибка конфигурации сервера. Пожалуйста, обратитесь к администратору.";
      }

      setError(errorMessage);
      hasNavigatedRef.current = false;

      // Логируем детали для отладки (только в dev режиме)
      if (env.DEV) {
        console.error("Login error:", e);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="auth-page">
      <div className="auth-glass-card">
        {isAuthenticated && user ? (
          <>
            <div className="auth-glass-card__header">
              <h1 className="auth-glass-card__title">Информация об аккаунте</h1>
              <p className="auth-glass-card__subtitle">Вы вошли в систему</p>
            </div>
            <AccountInfo />
          </>
        ) : (
          <>
            <div className="auth-glass-card__header">
              <div className="auth-glass-card__logo">
                <img src="https://upload.wikimedia.org/wikipedia/commons/c/c3/Coat_of_arms_of_Tuva.svg" alt="Герб" />
              </div>
              <h1 className="auth-glass-card__title">Вход</h1>
              <p className="auth-glass-card__subtitle">Войдите в свой аккаунт</p>
            </div>
            
            {error ? <Alert type="error" message={error} showIcon={false} /> : null}
            
            <Form 
              layout="vertical" 
              onFinish={onFinish}
              className="auth-glass-form"
            >
              <Form.Item
                label="Email"
                name="email"
                rules={[
                  { required: true, message: "Введите email" },
                  {
                    type: "email",
                    message: "Введите корректный email (например: user@example.com)"
                  },
                  {
                    validator: (_, value) => {
                      if (!value) return Promise.resolve();
                      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
                      if (!emailRegex.test(value)) {
                        return Promise.reject(new Error('Email должен содержать полное доменное имя (например: user@mail.ru)'));
                      }
                      return Promise.resolve();
                    }
                  }
                ]}
              >
                <Input
                  type="email"
                  placeholder="you@example.org"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                />
              </Form.Item>
              <Form.Item
                label="Пароль"
                name="password"
                rules={[{ required: true, message: "Введите пароль" }]}
              >
                <Input.Password placeholder="••••••••" autoComplete="current-password" />
              </Form.Item>
              <Form.Item style={{ marginBottom: 0 }}>
                <Button type="primary" htmlType="submit" loading={loading} block>
                  Войти
                </Button>
              </Form.Item>
            </Form>

            <div className="auth-glass-card__footer">
              <p className="auth-glass-card__footer-text">
                Нет аккаунта?{" "}
                <a href="#/register" className="auth-glass-card__link" onClick={(e) => { e.preventDefault(); navigate("/register"); }}>
                  Зарегистрироваться
                </a>
              </p>
              <a
                href="#/"
                className="auth-glass-card__home"
                onClick={(e) => { e.preventDefault(); navigate("/"); }}
              >
                На главную
              </a>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
