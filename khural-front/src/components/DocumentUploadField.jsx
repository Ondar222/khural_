import React from "react";
import { App, Button, Select, Space, Upload } from "antd";
import { DeleteOutlined, UploadOutlined } from "@ant-design/icons";
import { cmsFileUrl } from "../utils/cmsImages.js";

const ACCEPTED_EXTENSIONS =
  ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.txt,.rtf,.csv";

export default function DocumentUploadField({
  value,
  onChange,
  documents = [],
  loading = false,
  disabled = false,
  onOpenChange,
}) {
  const { message } = App.useApp();
  const file =
    value?.file && typeof File !== "undefined" && value.file instanceof File
      ? value.file
      : null;
  const fileId = String(value?.fileId || "").trim();

  const handleSelect = React.useCallback(
    (nextFile) => {
      if (!nextFile) return Upload.LIST_IGNORE;
      const extension = String(nextFile.name || "").split(".").pop()?.toLowerCase();
      const accepted = ACCEPTED_EXTENSIONS.split(",").some(
        (item) => item.slice(1) === extension
      );
      if (!accepted) {
        message.error("Выберите файл документа поддерживаемого формата");
        return Upload.LIST_IGNORE;
      }

      onChange?.({ fileId: "", file: nextFile });
      return Upload.LIST_IGNORE;
    },
    [message, onChange]
  );

  const options = documents.map((document) => ({
    value: String(document.id),
    label: `${document.title || document.name || "Документ"} (${document.type || "—"})`,
  }));
  const selectedDocument = documents.find(
    (document) => String(document.id) === fileId
  );
  const fileUrl = fileId ? cmsFileUrl(fileId) : "";

  return (
    <div>
      {file ? (
        <Space wrap>
          <span>{file.name}</span>
          <Upload
            accept={ACCEPTED_EXTENSIONS}
            maxCount={1}
            showUploadList={false}
            disabled={disabled}
            beforeUpload={handleSelect}
          >
            <Button icon={<UploadOutlined />} disabled={disabled}>
              Заменить файл
            </Button>
          </Upload>
          <Button
            danger
            icon={<DeleteOutlined />}
            disabled={disabled}
            onClick={() => onChange?.(undefined)}
          >
            Удалить
          </Button>
        </Space>
      ) : (
        <Space direction="vertical" style={{ width: "100%" }}>
          <Select
            value={fileId || undefined}
            placeholder="Выберите существующий документ"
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
            onChange={(nextFileId) =>
              onChange?.(
                nextFileId ? { fileId: String(nextFileId), file: null } : undefined
              )
            }
          />
          <Upload
            accept={ACCEPTED_EXTENSIONS}
            maxCount={1}
            showUploadList={false}
            disabled={disabled}
            beforeUpload={handleSelect}
          >
            <Button icon={<UploadOutlined />} disabled={disabled}>
              Загрузить новый файл
            </Button>
          </Upload>
          {fileId && fileUrl ? (
            <a href={fileUrl} target="_blank" rel="noreferrer">
              {selectedDocument?.title || selectedDocument?.name || "Открыть документ"}
            </a>
          ) : null}
        </Space>
      )}
      <div style={{ fontSize: 12, opacity: 0.7, marginTop: 6 }}>
        Выберите существующий документ или загрузите новый. Новый файл загрузится
        при сохранении страницы.
      </div>
    </div>
  );
}
