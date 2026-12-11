import React from "react";
import { useI18n } from "../context/I18nContext.jsx";
import SideNav from "../components/SideNav.jsx";
import {
  deputyReceptionSchedule,
  leadershipReceptionSchedule,
} from "../data/appealsReceptionSchedules.js";

const tableCellStyle = {
  border: "1px solid #d1d5db",
  padding: "12px",
  textAlign: "left",
  verticalAlign: "top",
  whiteSpace: "pre-line",
};

function ReceptionScheduleTable({ title, rows }) {
  return (
    <>
      <h2 style={{ fontSize: 20, fontWeight: 700, margin: "28px 0 16px" }}>{title}</h2>
      <div style={{ overflowX: "auto", marginBottom: 28 }}>
        <table
          style={{
            borderCollapse: "collapse",
            minWidth: 920,
            width: "100%",
            background: "#fff",
          }}
        >
          <thead>
            <tr>
              {[
                "№",
                "Ф. И. О. депутата",
                "Время приема",
                "Место проведения",
                "Контактное лицо, № тел.",
              ].map((heading) => (
                <th key={heading} scope="col" style={{ ...tableCellStyle, background: "#f3f4f6" }}>
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={row.number} style={{ background: index % 2 ? "#f9fafb" : "#fff" }}>
                <td style={tableCellStyle}>{row.number}</td>
                <td style={tableCellStyle}>{row.name}</td>
                <td style={tableCellStyle}>{row.schedule}</td>
                <td style={tableCellStyle}>{row.location}</td>
                <td style={tableCellStyle}>{row.contact}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default function AppealsSchedule() {
  const { t } = useI18n();

  return (
    <section className="section">
      <div className="container">
        <div className="page-grid">
          <div className="page-grid__main">
            <div style={{ marginBottom: 16 }}>
              <a href="/appeals" className="btn" style={{ padding: "8px 16px", fontSize: 14 }}>
                &larr; Назад к способам подачи обращений
              </a>
            </div>
            <h1 className="h1-compact">{t("График приема граждан")}</h1>

            <div className="tile" style={{ marginBottom: 24 }}>
              <p style={{ fontSize: 16, lineHeight: 1.6, margin: 0 }}>
                Приём граждан в Верховном Хурале (парламенте) Республики Тыва осуществляется в
                соответствии с установленным графиком. При обращении при себе необходимо иметь
                документ, удостоверяющий личность.
              </p>
              <p style={{ fontSize: 15, lineHeight: 1.6, margin: "16px 0 0" }}>
                Организацию личного приема граждан, в том числе предварительной записи, осуществляют
                помощники Председателя и заместителя Председателя Верховного Хурала, специалисты
                приемных руководителей, советники комитетов и помощники депутатов.
              </p>

              <ReceptionScheduleTable
                title="График приема граждан руководством и председателями комитетов Верховного Хурала (парламента) Республики Тыва"
                rows={leadershipReceptionSchedule}
              />
              <ReceptionScheduleTable
                title="График приема граждан депутатами Верховного Хурала Республики Тыва"
                rows={deputyReceptionSchedule}
              />

              <p style={{ fontSize: 15, lineHeight: 1.6, marginBottom: 0 }}>
                Для уточнения графика приема обращайтесь в приемную по телефонам, указанным в
                разделе «Контакты». Предварительная запись может быть обязательной.
              </p>
            </div>
          </div>
          <SideNav loadPages={true} autoSection={true} />
        </div>
      </div>
    </section>
  );
}
