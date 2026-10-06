/**
 * Uma NF-e de compra (leiaute 4.00) de exemplo para os testes: com namespace,
 * assinatura, protocolo, IPI, ICMS-ST, frete, desconto e duas duplicatas.
 * Item 1: 2 caixas de camiseta (EAN válido); item 2: fita sem GTIN.
 */
export function nfeAmostra({ chave = '31261011222333000181550010000123451000123456', destCnpj = '11222333000181', emitCnpj = '44555666000177', semDup = false } = {}) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe Id="NFe${chave}" versao="4.00">
<ide><cUF>31</cUF><natOp>VENDA DE MERCADORIA</natOp><mod>55</mod><serie>1</serie><nNF>12345</nNF><dhEmi>2026-10-01T10:30:00-03:00</dhEmi><tpNF>1</tpNF><finNFe>1</finNFe></ide>
<emit><CNPJ>${emitCnpj}</CNPJ><xNome>DISTRIBUIDORA NORTE LTDA</xNome><xFant>Distribuidora Norte</xFant><enderEmit><xLgr>Rua A</xLgr><xMun>Belo Horizonte</xMun><UF>MG</UF><fone>3133334444</fone></enderEmit></emit>
<dest><CNPJ>${destCnpj}</CNPJ><xNome>ESTILO MODA &amp; CIA</xNome></dest>
<det nItem="1"><prod><cProd>CX-CAM-12</cProd><cEAN>7891000315507</cEAN><xProd>CAMISETA BASICA PRETA CX C/12</xProd><NCM>61091000</NCM><CFOP>5102</CFOP><uCom>CX</uCom><qCom>2.0000</qCom><vUnCom>240.0000000000</vUnCom><vProd>480.00</vProd><cEANTrib>7891000315507</cEANTrib><uTrib>CX</uTrib><qTrib>2.0000</qTrib><vFrete>20.00</vFrete><vDesc>10.00</vDesc></prod>
<imposto><ICMS><ICMS10><orig>0</orig><CST>10</CST><vICMSST>12.00</vICMSST></ICMS10></ICMS><IPI><cEnq>999</cEnq><IPITrib><CST>50</CST><vIPI>24.00</vIPI></IPITrib></IPI></imposto></det>
<det nItem="2"><prod><cProd>FITA-01</cProd><cEAN>SEM GTIN</cEAN><xProd>FITA ADESIVA TRANSPARENTE</xProd><NCM>39191010</NCM><CFOP>5102</CFOP><uCom>UN</uCom><qCom>10.0000</qCom><vUnCom>3.5000</vUnCom><vProd>35.00</vProd><cEANTrib>SEM GTIN</cEANTrib></prod>
<imposto><ICMS><ICMS00><CST>00</CST></ICMS00></ICMS></imposto></det>
<total><ICMSTot><vProd>515.00</vProd><vST>12.00</vST><vFrete>20.00</vFrete><vDesc>10.00</vDesc><vIPI>24.00</vIPI><vNF>561.00</vNF></ICMSTot></total>
${semDup ? '' : '<cobr><fat><nFat>12345</nFat><vOrig>561.00</vOrig><vLiq>561.00</vLiq></fat><dup><nDup>001</nDup><dVenc>2026-10-31</dVenc><vDup>280.50</vDup></dup><dup><nDup>002</nDup><dVenc>2026-11-30</dVenc><vDup>280.50</vDup></dup></cobr>'}
<detPag><tPag>15</tPag><vPag>561.00</vPag></detPag>
</infNFe><Signature xmlns="http://www.w3.org/2000/09/xmldsig#"><SignatureValue>abc</SignatureValue></Signature></NFe>
<protNFe versao="4.00"><infProt><chNFe>${chave}</chNFe><cStat>100</cStat><xMotivo>Autorizado o uso da NF-e</xMotivo></infProt></protNFe></nfeProc>`;
}
