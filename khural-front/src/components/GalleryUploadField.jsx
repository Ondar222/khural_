import React from "react";
import { App, Button, Select, Space, Upload } from "antd";
import { DeleteOutlined, UploadOutlined } from "@ant-design/icons";
import { UploadApi } from "../api/client.js";
import { cmsImageUrl } from "../utils/cmsImages.js";

const MAX_IMAGE_SIZE_MB = 10;

export default function GalleryUploadField({
  value = [],
  onChange,
  documents = [],
  loading = false,
  disabled = false,
  onOpenChange,
}) {
  const { message } = App.useApp();
  const [uploadingCount, setUploadingCount] = React.useState(0);
  const valueRef = React.useRef([]);
  const fileIds = Array.isArray(value) ? value.map(String) : [];

  React.useEffect(() => {
    valueRef.current = Array.isArray(value) ? value.map(String) : [];
  }, [value]);

  const setFileIds = React.useCallback(
    (nextValue) => {
      const uniqueIds = [...new Set((Array.isArray(nextValue) ? nextValue : []).map(String))];
      valueRef.current = uniqueIds;
      onChange?.(uniqueIds);
    },
    [onChange]
  );

  const handleUpload = React.useCallback(
    async (file) => {
      if (!file) return Upload.LIST_IGNORE;
      const mime = typeof file.type === "string" ? file.type : "";
      if (mime && !mime.startsWith("image/")) {
        message.error("Выберите файл изображения");
        return Upload.LIST_IGNORE;
      }

      const sizeMb = (file.size || 0) / (1024 * 1024);
      if (sizeMb > MAX_IMAGE_SIZE_MB) {
        message.error(`Файл слишком большой. Максимум ${MAX_IMAGE_SIZE_MB} МБ`);
        return Upload.LIST_IGNORE;
      }

      setUploadingCount((count) => count + 1);
      try {
        const uploaded = await UploadApi.upload(file);
        const fileId = uploaded?.id ?? uploaded?.file?.id ?? uploaded?.fileId;
        if (fileId == null || String(fileId).trim() === "") {
          throw new Error("Сервер не вернул идентификатор загруженного изображения");
        }
        setFileIds([...valueRef.current, String(fileId)]);
      } catch (error) {
        console.error("Не удалось загрузить изображение галереи:", error);
        message.error(error?.message || "Не удалось загрузить изображение");
      } finally {
        setUploadingCount((count) => Math.max(0, count - 1));
      }

      return Upload.LIST_IGNORE;
    },
    [message, setFileIds]
  );

  const imageDocuments = documents.filter((document) =>
    String(document?.type || "").toLowerCase().includes("image")
  );
  const options = imageDocuments.map((document) => ({
    value: String(document.id),
    label: document.title || document.name || "Изображение",
  }));
  const documentById = new Map(
    imageDocuments.map((document) => [String(document.id), document])
  );

  return (
    <div>
      <Select
        mode="multiple"
        value={fileIds}
        placeholder="Выберите существующие изображения"
        loading={loading}
        disabled={disabled}
        onOpenChange={onOpenChange}
        showSearch
        allowClear
        filterOption={(input, option) =>
          String(option?.label || "")
            .toLowerCase()
            .includes(String(input || "").toLowerCase())
        }
        options={options}
        onChange={setFileIds}
      />
      {fileIds.length > 0 ? (
        <Space wrap style={{ marginTop: 10 }}>
          {fileIds.map((fileId) => {
            const document = documentById.get(fileId);
            const imageUrl = cmsImageUrl(fileId);
            return (
              <div
                key={fileId}
                style={{
                  position: "relative",
                  width: 96,
                  height: 72,
                  border: "1px solid #d9d9d9",
                  borderRadius: 6,
                  overflow: "hidden",
                }}
              >
                <img
                  src={imageUrl}
                  alt={document?.title || document?.name || "Изображение галереи"}
                  title={document?.title || document?.name || fileId}
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
                <Button
                  danger
                  size="small"
                  icon={<DeleteOutlined />}
                  aria-label="Удалить изображение из галереи"
                  disabled={disabled}
                  onClick={() =>
                    setFileIds(valueRef.current.filter((item) => item !== fileId))
                  }
                  style={{
                    position: "absolute",
                    top: 2,
                    right: 2,
                    paddingInline: 5,
                  }}
                />
              </div>
            );
          })}
        </Space>
      ) : null}
      <div style={{ marginTop: 10 }}>
        <Upload
          accept="image/*"
          multiple
          showUploadList={false}
          disabled={disabled}
          beforeUpload={handleUpload}
        >
          <Button
            icon={<UploadOutlined />}
            loading={uploadingCount > 0}
            disabled={disabled}
          >
            Загрузить изображения
          </Button>
        </Upload>
      </div>
      <div style={{ fontSize: 12, opacity: 0.7, marginTop: 6 }}>
        Можно выбрать несколько изображений до {MAX_IMAGE_SIZE_MB} МБ каждое.
      </div>
    </div>
  );
}
